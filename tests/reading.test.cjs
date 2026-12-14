const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { runInNewContext } = require('node:vm');

const html = readFileSync(resolve(__dirname,'../WOi.html'),'utf8');
function section(first, next) {
    const start = html.indexOf('function '+first+'(');
    const end = html.indexOf(next,start);
    assert.ok(start >= 0 && end > start, first);
    return html.slice(start,end);
}
function page(options={}) {
    const context = {currentLang:'ja', ...options};
    runInNewContext([
        section('escapeHtml','function getVerbPropertyClass('),
        section('sentenceVerbs','function extractWoiVerbJSON('),
        section('normalizeImportedVerb','function woiUUID('),
        section('cleanTextForSpeech','let speechGeneration'),
        section('getDiffHtml','function prefetchUpcomingLearningVerbs('),
        section('buildSentencePool','function shuffleSentenceRound('),
        section('renderQuiz',"window.addEventListener('keydown'")
    ].join('\n'),context);
    return context;
}

test('both furigana styles preserve the verb, display text and speech reading', () => {
    const p = page();
    for(const text of ['本(ほん)を読(よ)んだ。','本（ほん）を読（よ）んだ。']){
        const word = {origJP:text};
        p.attachVerbsToImportedWords([word],[{surface_form:'読んだ',dictionary_form:'読む',source:'orig'}]);
        assert.equal(word.verbData.length,1);
        const rendered = p.renderClickableJapaneseSentence(text,word.verbData);
        assert.match(rendered,/読[（(]よ[）)]んだ<\/span>。$/);
        assert.equal(rendered.replace(/<[^>]*>/g,''),text);
        assert.equal(p.cleanTextForSpeech(text),'ほんをよんだ。');
    }
});

test('Japanese typing ignores readings but still marks wrong characters', () => {
    const p = page();
    const target = '本（ほん）を読(よ)んだ。';
    assert.doesNotMatch(p.getDiffHtml('本を読んだ。',target),/diff-wrong/);
    assert.match(p.getDiffHtml('本を呼んだ。',target),/diff-wrong">呼/);
    p.currentLang = 'en';
    assert.equal(p.cleanTextForSpeech(target),target);
    assert.match(p.getDiffHtml('本を読んだ。',target),/diff-wrong/);
});

test('preview and sentence mode honor verb sources and keep older untagged verbs', () => {
    const word = {word:'来る',origJP:'きた。',genJP:'きた。',verbData:[
        {surface_form:'きた',dictionary_form:'来る',source:'orig'},
        {surface_form:'きた',dictionary_form:'着る',source:'gen'}
    ]};
    const card = {};
    const p = page({
        window:{innerWidth:390}, document:{getElementById:()=>card},
        session:{phase:'PREVIEW'}, words:[word], completedStudyCount:()=>1,
        ensureLearningWord:()=>word, learningSentenceSides:()=>['orig','gen'],
        prefetchUpcomingLearningVerbs(){}, autoSpeakLearningPhase(){}, t:key=>key
    });
    p.renderQuiz();
    assert.match(card.innerHTML,/openVerbTree\(&quot;来る[^<]+[\s\S]*openVerbTree\(&quot;着る/);
    assert.deepEqual(Array.from(p.buildSentencePool(),s=>s.verbData[0].dictionary_form),['来る','着る']);
    word.verbData = [{surface_form:'きた',dictionary_form:'来る'}];
    p.renderQuiz();
    assert.equal(card.innerHTML.match(/ja-verb-click/g).length,2);
    assert.ok(p.buildSentencePool().every(s=>s.verbData.length===1));
});
