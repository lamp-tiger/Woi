const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const vm = require('node:vm');

const html = readFileSync(join(__dirname,'../WOi.html'),'utf8');
const script = html.split('<script>')[1].split('</script>')[0].replace('\nstartWoi();','');
const sample = table => [1,2].map(n=>({
    id:table+n, word:table+n, status:'new', review_count:0, deleted:false, user_id:'test',
    orig_jp:'本（ほん）を読（よ）む。', gen_jp:'読（よ）んだ。', orig_cn:'读书。', gen_cn:'读过了。'
}));

// Execute the page script with an in-memory database. No account or network required.
async function page(){
    const log={writes:[],stats:[],alerts:[],rows:sample,fail:false};
    const db={
        rpc:async(_,params)=>{log.stats.push(params); return {data:{actual_new:1}}},
        from(table) {
            const filters={};
            let patch;
            const write=body=>{
                log.writes.push({table,body,filters});
                return log.fail ? {error:new Error('offline')} : {data:{id:filters.id}};
            };
            return {
                select(){return this}, eq(k,v){ filters[k]=v; return this; }, order(){return this},
                async range(a,b){return {data:(await log.rows(table)).slice(a,b+1)}},
                update(row){patch=row; return this}, single(){return write(patch)}, upsert:write
            };
        }
    };
    const noop=()=>{};
    const elements={};
    function element(id) {
        const hidden = new Set(['verb-tree-overlay','panel-sentences','quick-edit'].includes(id)?['hidden']:[]);
        return elements[id] ||= {classList:{contains:k=>hidden.has(k),toggle(k){hidden.has(k)?hidden.delete(k):hidden.add(k)}},
            setAttribute:noop,focus:noop,replaceChildren:noop};
    }
    const ctx=vm.createContext({
        console:{error:noop,log:noop,warn:noop}, crypto:require('node:crypto'),
        confirm:()=>true, alert:s=>log.alerts.push(s), localStorage:{getItem:()=>null,setItem:noop},
        supabase:{createClient:()=>db}, WoiJapaneseGrammar:require('../japanese-grammar.js'),
        addEventListener:(event,fn,options)=>{if(!options?.capture)log[event]=fn}, innerWidth:390, navigator:{},
        document:{getElementById:element, querySelector:element, addEventListener:noop}, setTimeout:noop, clearTimeout:noop
    });
    ctx.window=ctx;
    const run=s=>vm.runInContext(s,ctx);
    run(script);
    Object.assign(ctx,{
        shuffleArray:rows=>rows.slice(), renderStudyTimer:noop, renderGoalControls:noop, updateStats:noop,
        renderDailyStudyProgress:noop, updateLanguageUI:noop, loadResources:noop, loadPrompt:noop,
        loadDailyLogFromCloud:noop, stopAllSpeech:noop, setJapaneseSpeechNotice:noop,
        renderQuiz:noop, showPanel:p=>{log.panel=p}
    });
    run("currentUser={id:'test'};currentLang='ja';");
    await ctx.loadWords();
    ctx.prepareSession();
    return {run,ctx,log,element};
}

test('failed study save keeps the same answer and no count, retry patches progress only',async()=>{
    const {run,ctx,log}=await page();
    run("session.phase='ORIG_VERIFY'");
    log.fail=true;
    await ctx.handleNext();
    assert.equal(run('session.phase'),'ORIG_VERIFY');
    assert.equal(run('words[0].status'),'new');
    assert.equal(log.stats.length,0);
    assert.equal(log.alerts.length,1);
    log.fail=false;
    await Promise.all([ctx.handleNext(),ctx.handleNext()]);
    assert.equal(run('session.currentIndex'),1);
    assert.equal(log.stats.length,1);
    assert.equal(log.stats[0].p_lang,'ja');
    assert.deepEqual(Object.keys(log.writes[1].body).sort(),['next_time','status']);
    assert.equal(log.writes[1].filters.deleted,false);
});

test('delayed delete belongs to the original language, even when leaving immediately',async()=>{
    const {ctx,log,run}=await page();
    await ctx.handleMobileDelete();
    await ctx.switchLang('en');
    assert.equal(log.writes.length,1);
    assert.equal(log.writes[0].table,'vocab_gois');
    assert.equal(log.writes[0].body.deleted,true);
    assert.equal(run('currentLang'),'en');
    assert.equal(run('pendingMobileDelete'),null);
    assert.equal(run('words[0].word'),'vocab_words1');
});

test('failed or undone mobile deletion restores the same word',async()=>{
    const {ctx,log,run}=await page();
    await ctx.handleMobileDelete();
    await ctx.handleRetry();
    assert.equal(log.writes.length,0);
    log.fail=true;
    await ctx.handleMobileDelete();
    await ctx.handleNext();
    assert.equal(run('session.currentIndex'),0);
    assert.equal(run('session.phase'),'PREVIEW');
    assert.equal(run('words[0].deleted'),false);
});

test('rapid switching uses the final language and rebuilds the visible sentence panel',async()=>{
    const {ctx,log,run,element}=await page();
    element('panel-sentences').classList.toggle('hidden');
    let resume;
    const pending=new Promise(r=>{resume=r});
    log.rows=async table=>{if(table==='vocab_words')await pending;return sample(table)};
    const first=ctx.switchLang('en');
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(run('languageBusy'),true);
    await ctx.switchLang('pt');
    await ctx.switchLang('es');
    resume();
    await first;
    assert.equal(run('currentLang'),'es');
    assert.equal(run('session.queue[0].word'),'vocab_spanish1');
    assert.equal(log.panel,'sentences');
    assert.equal(run('languageBusy'),false);
});

test('IME, typing Delete, a held key, and open verb trees do not trigger shortcuts',async()=>{
    const {log,run,element}=await page();
    const input={id:'q-input',tagName:'INPUT'};
    const key=(key,other={})=>log.keydown({target:input,key,preventDefault(){},...other});
    await key('Enter',{isComposing:true});
    await key('Enter',{keyCode:229,target:{id:'edit-word'}});
    await key('Delete');
    await key('Enter',{repeat:true});
    element('verb-tree-overlay').classList.toggle('hidden');
    await key('Enter');
    assert.equal(run('session.phase'),'PREVIEW');
    assert.equal(log.writes.length,0);
    element('verb-tree-overlay').classList.toggle('hidden');
    await key('Enter');
    assert.equal(run('session.phase'),'GEN_PROMPT');
});

test('mobile Next ignores a drag and a stray edit click, still accepts intentional edits',async()=>{
    const {ctx,run,element}=await page();
    const e={detail:1,button:0,pointerType:'touch',pointerId:1,clientX:80,clientY:500,
        currentTarget:{},preventDefault(){},stopPropagation(){}};
    ctx.startMobileNextPress(e);
    ctx.endMobileNextPress({...e,clientY:530});
    await ctx.clickMobileNext(e);
    assert.equal(run('session.phase'),'PREVIEW');
    ctx.startMobileNextPress(e);
    ctx.endMobileNextPress(e);
    await ctx.clickMobileNext(e);
    await ctx.clickMobileEdit(e);
    assert.equal(run('session.phase'),'GEN_PROMPT');
    assert.equal(element('quick-edit').classList.contains('hidden'),true);
    ctx.startMobileEditPress(e);
    await ctx.clickMobileEdit(e);
    assert.equal(element('quick-edit').classList.contains('hidden'),false);
});

test('backup validation rejects wrong languages, duplicates and empty files before writing',async()=>{
    const {ctx,log}=await page();
    const [row]=sample('vocab_gois');
    for(const data of [{words:[]},{words:[{}]},{lang:'en',words:[row]},{words:[row,row]}]){
        assert.throws(()=>ctx.backupRows(data,'ja'));
    }
    assert.equal(log.writes.length,0);
});

test('a rejected backup batch never sends a separate clear or overwrites local state',async()=>{
    const {ctx,log,run}=await page();
    const [row]=sample('vocab_gois');
    const rows=ctx.backupRows({words:[{...row,word:'変更',origJP:'新（あたら）しい。'}]},'ja');
    log.fail=true;
    await assert.rejects(ctx.restoreWordRows(rows,'ja'),/offline/);
    assert.equal(log.writes.length,1);
    const [changed,removed]=log.writes[0].body;
    assert.equal(changed.orig_jp,'新（あたら）しい。');
    assert.equal(removed.deleted,true);
    assert.equal(run('words[0].word'),row.word);
});

test('the library loader reads past 1,000 rows and distinguishes a failed load from an empty list',async()=>{
    const {ctx,log,run}=await page();
    log.rows=()=>Array.from({length:1001},(_,i)=>({id:i,word:String(i)}));
    await ctx.loadWords();
    assert.equal(run('words.length'),1001);
    log.rows=()=>{throw new Error('offline')};
    await ctx.loadWords();
    assert.equal(run('wordsLoadFailed'),true);
    log.rows=()=>[];
    await ctx.loadWords();
    assert.equal(run('wordsLoadFailed'),false);
});

test('export after editing waits for storage and skips the download on failure',async()=>{
    for (const fail of [true,false]) {
        const {ctx,log}=await page();
        let resume,content;
        const saved=new Promise(resolve=>{resume=resolve});
        log.fail=fail;
        const save=ctx.saveWordChanges;
        ctx.saveWordChanges=async(...args)=>{await saved;return save(...args)};
        ctx.document.createElement=()=>({click(){}});
        ctx.Blob=Blob;
        ctx.URL={createObjectURL(blob){content=blob;return 'blob:local'}};
        const edit=ctx.editLibraryField(0,'word',{value:'変更'});
        const download=ctx.exportData();
        assert.equal(content,undefined);
        resume();
        await Promise.all([edit,download]);
        if (fail) assert.equal(content,undefined);
        else {
            const data=JSON.parse(await content.text());
            assert.equal(data.words[0].word,'変更');
            assert.equal(data.lang,'ja');
        }
    }
});

test('site root and index bookmarks open the same release, preserving links',()=>{
    const source=readFileSync(join(__dirname,'../index.html'),'utf8').split('<script>')[1].split('</script>')[0];
    for(const entry of ['', 'index.html']) {
        const location=new URL('https://example.test/Woi/'+entry+'?test=1#learn');
        let target;
        location.replace=value=>{target=value};
        vm.runInNewContext(source,{location,URL});
        assert.equal(target,'https://example.test/Woi/WOi.html?test=1#learn');
    }
});

test('a complete learning cycle advances once and makes its sentences available',async()=>{
    const {ctx,log,run}=await page();
    assert.equal(ctx.buildSentencePool().length,0);
    const steps=['GEN_PROMPT','GEN_VERIFY','ORIG_PROMPT','ORIG_VERIFY','PREVIEW'];
    for(const phase of steps) {
        await ctx.handleNext();
        assert.equal(run('session.phase'),phase);
    }
    assert.equal(log.writes.length,1);
    assert.equal(log.stats.length,1);
    assert.equal(ctx.buildSentencePool().length,2);
});
