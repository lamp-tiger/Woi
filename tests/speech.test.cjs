const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {runInNewContext} = require('node:vm');

const page = readFileSync(join(__dirname, '../WOi.html'), 'utf8');
const source = page.slice(page.indexOf('    function isJapanVoice('), page.indexOf('    function speakLearningSentence('));
const sentencePlayback = page.slice(page.indexOf('    function getSentenceAutoToken('),
    page.indexOf('    function replaySentence('));
const ja = {name:'Nanami', lang:'ja-JP'};
const en = {name:'English', lang:'en-US'};

function mock(initial = [], {native = true} = {}) {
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
    const plays = [], responses = [];
    const audio = {
        paused:true, src:'', currentTime:0, pause(){this.paused=true},
        play(){this.paused=false;plays.push(this.src);return (responses.shift() || (()=>Promise.resolve()))()}
    };
    const ctx = {
        Audio:function(){return audio},
        cancelSentenceAutoGesture(){}, cancelSentenceAutoNext(){},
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
    if (native) ctx.window.speechSynthesis=ctx.speechSynthesis;
    runInNewContext(source + sentencePlayback,ctx);
    Object.assign(ctx,{
        sentenceSession:{index:0,items:[{text:'日本語。'}]},
        sentenceAutoGeneration:0, sentenceAutoNextMode:2,
        sentenceAutoNextTimer:null, sentenceAutoTapTimer:null, sentenceRepeatTimer:null, sentenceSpeakStartTimer:null,
        isSentencePanelVisible:()=>true
    });
    return {ctx,status,timers,listeners,gestures,spoken,plays,audio,responses,advance, setVoices(list){voices=list},
        play(text, callbacks){ctx.safeSpeakUtterance(text,runInNewContext('++speechGeneration',ctx),callbacks)}};
}

test('first mobile gesture enqueues a nonempty muted Japanese warmup once', () => {
    const x=mock();
    x.gestures.get('pointerup').fn();
    x.gestures.get('click').fn();
    assert.deepEqual(x.spoken.map(v=>[v.text,v.lang,v.volume]),[[' ','ja-JP',0]]);
});

test('nonempty English-only list uses online Japanese immediately', () => {
    const x=mock([en]);
    x.play('最初（さいしょ）の文（ぶん）。');
    assert.equal(x.spoken.length,0);
    const url=new URL(x.plays[0]);
    assert.equal(url.hostname,'fanyi.baidu.com');
    assert.equal(url.searchParams.get('text'),'さいしょのぶん。');
    assert.equal(url.searchParams.get('lan'),'jp');
    assert.equal(x.audio.playbackRate,0.9);
});

test('polls an empty voice list without a voiceschanged event',async()=>{
    const x=mock();
    x.play('日本語。');
    await x.advance(300);
    assert.equal(x.plays.length,0);
    x.setVoices([ja]);
    await x.advance(150);
    assert.equal(x.spoken[0].voice,ja);
    assert.equal(x.timers.size,0);
    assert.equal(x.listeners.size,1);
});

test('voice event resolves wait and clears the unavailable notice',async()=>{
    const x=mock();
    x.ctx.japaneseSpeechUnavailable();
    x.play('日本語。');
    x.setVoices([ja]);
    for(const fn of x.listeners.keys()) fn();
    await Promise.resolve();
    assert.equal(x.spoken[0].voice,ja);
    assert.equal(x.status.hidden,true);
    assert.equal(x.timers.size,0);
});

test('empty list times out after 600ms and uses online audio',async()=>{
    const x=mock();
    x.play('日本語。');
    await x.advance(599);
    assert.equal(x.plays.length,0);
    await x.advance(1);
    assert.match(x.plays[0], /fanyi\.baidu/);
    assert.equal(x.listeners.size,1);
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


test('supports Japanese online playback without speechSynthesis',()=>{
    const x=mock([], {native:false});
    x.ctx.speakText('日本語。');
    assert.equal(x.plays.length,1);
});

test('native voice failure tries Baidu, Google and Youdao for a short chunk',async()=>{
    const x=mock([ja]);
    let errors=0;
    x.play('日'.repeat(14),{onError:()=>errors++});
    x.spoken[0].onerror({error:'network'});
    assert.equal(new URL(x.plays[0]).hostname,'fanyi.baidu.com');
    x.audio.onerror();
    assert.equal(new URL(x.plays[1]).hostname,'translate.google.com');
    x.responses.push(()=>Promise.reject(new Error('unavailable')));
    x.audio.onerror();
    const youdao=new URL(x.plays[2]);
    assert.equal(youdao.hostname,'dict.youdao.com');
    assert.equal(youdao.searchParams.get('le'),'jap');
    assert.equal(youdao.searchParams.get('audio'),'日'.repeat(14));
    assert.equal(errors,0);
    await new Promise(setImmediate);
    assert.equal(errors,1);
});

test('Youdao is skipped for a 15-character chunk',()=>{
    const x=mock([en]);
    let errors=0;
    x.play('日'.repeat(15),{onError:()=>errors++});
    x.audio.onerror();
    x.audio.onerror();
    assert.deepEqual(x.plays.map(url=>new URL(url).hostname),['fanyi.baidu.com','translate.google.com']);
    assert.equal(errors,1);
});

test('an audio source that never starts retries after exactly six seconds',async()=>{
    const x=mock([en]);
    x.play('日本語。');
    await x.advance(5999);
    assert.equal(x.plays.length,1);
    await x.advance(1);
    assert.match(x.plays[1],/translate\.google/);
    x.audio.onplaying();
    assert.equal(x.timers.size,0);
});

test('NotAllowedError is silent and does not switch sources or advance',async()=>{
    const x=mock([en]);
    x.responses.push(()=>Promise.reject(Object.assign(new Error(),{name:'NotAllowedError'})));
    let outcomes=0;
    x.play('日本語。',{onError:()=>outcomes++,onEnd:()=>outcomes++});
    await new Promise(setImmediate);
    assert.equal(x.plays.length,1);
    assert.equal(outcomes,0);
    assert.equal(x.timers.size,0);
    assert.equal(x.audio.paused,true);
});

test('late muted warmup cannot stop the real sentence after the first tap',async()=>{
    const x=mock([en]);
    let warmupDone;
    x.responses.push(()=>new Promise(resolve=>{warmupDone=resolve}));
    x.gestures.get('pointerup').fn();
    assert.ok(x.audio.muted);
    x.play('日本語。');
    assert.equal(x.audio.muted,false);
    warmupDone();
    await Promise.resolve();
    assert.equal(x.audio.paused,false);
    assert.match(x.audio.src,/fanyi\.baidu/);
});

test('splits at punctuation, hard-splits long runs and preserves characters',()=>{
    const x=mock([en]);
    const sentence='あ'.repeat(90)+'、'+'𠮷'.repeat(121)+'。';
    const chunks=Array.from(x.ctx.splitJapaneseTTSChunks(sentence));
    assert.deepEqual(chunks.map(s=>[...s].length),[91,120,2]);
    assert.equal(chunks.join(''),sentence);
});

test('two learning sentences play in sequence after all segments of the first end',()=>{
    const x=mock([en]);
    x.ctx.speakTextSequence(['日'.repeat(125)+'。','次の文。']);
    assert.equal(x.plays.length,1);
    assert.equal(new URL(x.plays[0]).searchParams.get('text'),'日'.repeat(90));
    x.audio.onended();
    assert.equal(x.plays.length,2);
    assert.equal(new URL(x.plays[1]).searchParams.get('text'),'日'.repeat(35)+'。');
    x.audio.onended();
    assert.equal(new URL(x.plays[2]).searchParams.get('text'),'次の文。');
    x.audio.onended();
    assert.equal(x.plays.length,3);
});

test('stopping a sentence ignores late segment events and rejected play promises',async()=>{
    const x=mock([en]);
    const old='日'.repeat(122)+'。';
    let rejectOld, ended=0;
    x.responses.push(()=>new Promise((_,reject)=>{rejectOld=reject}));
    x.play(old,{onEnd:()=>ended++});
    const oldEnded=x.audio.onended, oldError=x.audio.onerror;
    x.ctx.stopAllSpeech();
    assert.equal(x.audio.paused,true);
    assert.equal(x.audio.currentTime,0);
    x.play('新しい文。');
    oldEnded();
    oldError();
    rejectOld(new Error('aborted'));
    await Promise.resolve();
    assert.equal(x.plays.length,2);
    assert.equal(ended,0);
    assert.equal(x.audio.paused,false);
});

test('automatic sentence mode reads twice before advancing',async()=>{
    const x=mock([en]);
    let advances=0;
    x.ctx.nextSentence=()=>advances++;
    x.ctx.beginCurrentSentenceAutoRead();
    assert.equal(x.plays.length,1);
    x.audio.onended();
    await x.advance(450);
    assert.equal(x.plays.length,2);
    assert.equal(advances,0);
    x.audio.onended();
    await x.advance(1999);
    assert.equal(advances,0);
    await x.advance(1);
    assert.equal(advances,1);
});
