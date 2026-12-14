const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {runInNewContext} = require('node:vm');

const page = readFileSync(join(__dirname, '../WOi.html'), 'utf8');
const source = page.slice(page.indexOf('    function isJapanVoice('), page.indexOf('    function speakText('));
const ja = {name:'Nanami', lang:'ja-JP'};
const en = {name:'English', lang:'en-US'};

function mock(initial = []) {
    let voices = initial;
    let nextTimer = 0;
    let now = 10000;
    const timers = new Map(), listeners = new Map(), gestures = new Map(), spoken = [];
    const addTimer = (fn, delay, repeat) => {
        const id = ++nextTimer;
        timers.set(id, {fn, delay, repeat, at:now+delay});
        return id;
    };
    const advance = async (ms) => {
        const end = now + ms;
        while (true) {
            const next = [...timers].sort(([,a],[,b])=>a.at-b.at)[0];
            if (!next || next[1].at > end) break;
            const [id,t] = next;
            now = t.at;
            if (t.repeat) t.at += t.delay;
            else timers.delete(id);
            t.fn();
            await Promise.resolve();
        }
        now = end;
    };
    const status = {};
    const ctx = {
        currentLang:'ja', sentenceSpeechRate:0.9, navigator:{userAgent:'EdgA/1'},
        window:{addEventListener:(event, fn, options)=>gestures.set(event,{fn,options})},
        document:{addEventListener(){}, getElementById:()=>status},
        Date:{now:()=>now},
        setTimeout:(fn,delay)=>addTimer(fn,delay,false), setInterval:(fn,delay)=>addTimer(fn,delay,true),
        clearTimeout:id=>timers.delete(id), clearInterval:id=>timers.delete(id),
        SpeechSynthesisUtterance:class {constructor(text){this.text=text}},
        japaneseFuriganaPattern:()=>/[（(]([ぁ-んァ-ヶー\s]+)[）)]/gu,
        speechSynthesis:{
            getVoices:()=>voices, speak:utterance=>spoken.push(utterance), cancel(){}, resume(){},
            addEventListener:(event,fn)=>listeners.set(fn,event),
            removeEventListener:(event,fn)=>listeners.delete(fn)
        }
    };
    ctx.window.speechSynthesis=ctx.speechSynthesis;
    runInNewContext(source,ctx);
    return {ctx,status,timers,listeners,gestures,spoken,advance, setVoices(list){voices=list},
        play(text){ctx.safeSpeakUtterance(text,runInNewContext('++speechGeneration',ctx))}};
}

test('first mobile gesture enqueues a nonempty muted Japanese warmup once', () => {
    const x=mock();
    x.gestures.get('pointerup').fn();
    x.gestures.get('click').fn();
    assert.deepEqual(x.spoken.map(v=>[v.text,v.lang,v.volume]),[[' ','ja-JP',0]]);
});

test('polls for Japanese voices even when English is already available and no event fires',async()=>{
    const x=mock([en]);
    x.play('最初（さいしょ）の文（ぶん）。');
    await x.advance(2400);
    assert.equal(x.spoken.length,0);
    x.setVoices([en,ja]);
    await x.advance(150);
    assert.equal(x.spoken[0].voice,ja);
    assert.equal(x.spoken[0].text,'さいしょのぶん。');
    assert.equal(x.timers.size,0);
    assert.equal(x.listeners.size,0);
});

test('voice event can resolve the wait before the first poll',async()=>{
    const x=mock();
    x.play('日本語。');
    x.setVoices([ja]);
    for(const fn of x.listeners.keys()) fn();
    await Promise.resolve();
    assert.equal(x.spoken[0].voice,ja);
    assert.equal(x.timers.size,0);
});

test('empty list at timeout attempts speech by language',async()=>{
    const x=mock();
    x.play('日本語。');
    await x.advance(3500);
    assert.equal(x.spoken[0].lang,'ja-JP');
    assert.equal(x.spoken[0].voice,undefined);
    assert.equal(x.listeners.size,0);
});

test('English-only list at timeout displays the Japanese warning without using English',async()=>{
    const x=mock([en]);
    x.play('日本語。');
    await x.advance(3500);
    assert.equal(x.spoken.length,0);
    assert.match(x.status.textContent,/利用できません/);
});

test('switching languages while waiting does not play the old sentence',async()=>{
    const x=mock();
    x.play('古い文。');
    x.ctx.currentLang='en';
    x.setVoices([en]);
    x.play('New sentence.');
    assert.equal(x.spoken.length,1);
    x.setVoices([en,ja]);
    await x.advance(3500);
    assert.deepEqual(x.spoken.map(v=>v.text),['New sentence.']);
});
