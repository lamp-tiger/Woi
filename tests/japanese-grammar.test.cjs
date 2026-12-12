const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { runInNewContext } = require('node:vm');
const grammar = require('../japanese-grammar.js');

const examples = [
    ['連絡する','連絡してください','suru',['te','te-request']],
    ['書く','書いていただけないでしょうか','godan-ku',
        ['te','connector-いただく','potential','negative','supposition-negative','question-question-base']],
    ['書く','書きたかった','godan-ku',['stem','desiderative','adjective-past']],
    ['書く','書かないでください','godan-ku',['negative','negative-link','negative-request']],
    ['書く','書かないでいただけないでしょうか','godan-ku',
        ['negative','negative-link','negative-link-itadaku','potential','negative','supposition-negative','question-question-base']],
    ['書く','書いてみていただけないでしょうか','godan-ku',
        ['te','connector-みる','te','connector-いただく','potential','negative','supposition-negative','question-question-base']],
    ['書く','書く','godan-ku',['dictionary']],
    ['書く','書き','godan-ku',['stem']],
    ['書く','書いた','godan-ku',['past']],
    ['書く','書かなかった','godan-ku',['negative','negative-past']],
    ['書く','書きたくなかったです','godan-ku',
        ['stem','desiderative','adjective-negative','negative-past','adjective-polite-past']],
    ['書く','書いていただけませんか','godan-ku',
        ['te','connector-いただく','potential','stem','polite','polite-negative','question-polite-negative']],
    ['書く','書いてくださいますか','godan-ku',
        ['te','connector-くださる','stem','polite','question-polite']],
    ['書く','書いておかなければならない','godan-ku',['te','connector-おく','negative','obligation']],
    ['書く','書いてもよかった','godan-ku',['te','permission','adjective-past']],
    ['書く','書いといた','godan-ku',['te','short-oku-te','past']],
    ['読む','読んじゃっておいた','godan-mu',['te','short-shimau-de','te','connector-おく','past']],
    ['読む','読んでた','godan-mu',['te','short-iru-de','past']],
    ['食べる','食べれない','ichidan',['short-potential','negative']],
    ['読む','お読みになった','godan-mu',['stem','honorific-ni-naru','past']],
    ['連絡する','ご連絡いたしました','suru',['stem','humble-itasu','stem','polite','polite-past']],
    ['いく','いった','godan-ku',['past']],
    ['行く','行って','godan-ku',['te']],
    ['泳ぐ','泳いで','godan-gu',['te']],
    ['くる','こなかった','kuru',['negative','negative-past']],
    ['来る','来て','kuru',['te']],
    ['ある','なかった','godan-ru',['negative','negative-past']],
    ['いい','よかった','i-adjective',['adjective-past']],
    ['高い','高くなかった','i-adjective',['adjective-negative','negative-past']],
    ['書く','書かなきゃ','godan-ku',['negative','short-obligation']],
    ['抑える','抑えとく','ichidan',['te','short-oku-te']],
    ['抑える','抑えとかないといけませんね','ichidan',
        ['te','short-oku-te','negative','negative-to-condition','to-obligation-いけません','obligation-ne']],
    ['読む','読んどかないといけない','godan-mu',
        ['te','short-oku-de','negative','negative-to-condition','to-obligation-いけない']]
];

for (const [lemma, surface, lexicalClass, steps] of examples) {
    test(lemma + ' → ' + surface, () => {
        const analysis = grammar.analyze(lemma,surface,lexicalClass);
        assert.equal(analysis.status,'matched');
        assert.deepEqual(analysis.paths[0].map(node => node.functionName),steps);
        assert.equal(analysis.paths[0].at(-1).surface,surface);
    });
}

for (const [lemma,surface,lexicalClass] of [
    ['書く','書いてくださいXYZ','godan-ku'],
    ['書く','書いていただけないでしょうかXYZ','godan-ku'],
    ['書く','書かなくてください','godan-ku'],
    ['書く','書きたくないでください','godan-ku'],
    ['書く','書いてないくてください','godan-ku'],
    ['書く','書きたです','godan-ku'],
    ['書く','書いたです','godan-ku'],
    ['書く','書くたい','godan-ku'],
    ['泳ぐ','泳いて','godan-gu'],
    ['連絡する','してください','suru'],
    ['抑える','抑えるといけませんね','ichidan']
]) {
    test('unknown: ' + surface, () => {
        assert.deepEqual(grammar.analyze(lemma,surface,lexicalClass),{status:'unknown',paths:[]});
    });
}

test('keeps distinct analyses through further conjugation', () => {
    const a = grammar.analyze('食べる','食べられなかった','ichidan');
    assert.equal(a.status,'ambiguous');
    assert.deepEqual(a.paths.map(path => path[0].functionName),['potential','passive','respect-passive']);
    assert.ok(a.paths.every(path => path.at(-1).surface==='食べられなかった'));
    assert.equal(grammar.analyze('書く','書かないで','godan-ku').status,'ambiguous');
    assert.ok(grammar.analyze('書く','書いてないでください','godan-ku').paths.some(path =>
        path.some(node => node.functionName === 'short-iru-te')));
});

test('lexical exceptions override the paradigm and compose through auxiliaries', () => {
    const exceptions = [{function_name:'te',result:'問うて',output_class:'te'}];
    const a = grammar.analyze('問う','問うてください','godan-u',exceptions);
    assert.equal(a.status,'matched');
    assert.deepEqual(a.paths[0].map(node=>node.surface),['問うて','問うてください']);
    assert.equal(grammar.analyze('問う','問ってください','godan-u',exceptions).status,'unknown');
    assert.equal(grammar.preview('問う','godan-u',exceptions).find(node=>node.functionName==='te').surface,'問うて');
    const polite = [{function_name:'polite',result:'おわします',output_class:'polite'}];
    assert.equal(grammar.analyze('居る','おわしました','godan-ru',polite).status,'matched');
});

test('all executable rules have unique IDs, sources, typed transitions and examples', () => {
    const ids = new Set();
    for (const rule of grammar.rules) {
        assert.ok(!ids.has(rule.id),rule.id);
        ids.add(rule.id);
        assert.match(rule.source,/^https:\/\//);
        for (const value of [rule.input,rule.output,rule.layer,rule.label,rule.meaning,
            rule.examples.positive,rule.examples.negative]) assert.ok(value,rule.id);
    }
});

test('the actual U-tree renderer lights only complete matches', () => {
    const html = readFileSync(resolve(__dirname,'../WOi.html'),'utf8');
    assert.ok(html.includes(`<script src="./japanese-grammar.js?v=${grammar.version}"></script>`));
    const start = html.indexOf('    const VERB_MEMORY_ORDER');
    const end = html.indexOf('    let verbTreeRequestId',start);
    assert.ok(start >= 0 && end > start);
    const context = {japaneseGrammar:grammar};
    runInNewContext(html.slice(start,end), context);
    const render = (target, paths) => context.renderVerbTree('書く',target,
        {verb_class:'godan-ku'}, {paths:paths.map(path=>path.map(context.addVerbMemoryCategory))}, []);
    const {paths} = grammar.analyze('書く','書きたかった','godan-ku');
    assert.match(render('書きたかった', paths), /verb-path-cell[^"]*path-lit">書きたかった/);
    assert.doesNotMatch(render('書きたかった余り', paths), /path-lit/);
    assert.doesNotMatch(render('書き', []), /path-lit/);
    assert.match(render('書き', []), /活用経路を特定できません/);
});

test('page uses verified fallback on exact dictionary miss and gives cloud entries priority', async () => {
    const html = readFileSync(resolve(__dirname,'../WOi.html'),'utf8');
    const start = html.indexOf('    const VERB_ENGINE_VERSION');
    const end = html.indexOf('    let verbTreeRequestId',start);
    assert.ok(start >= 0 && end > start);
    const cloud = {dictionary_form:'押さえる',verb_class:'ichidan',reading:'おさえる',id:'test'};
    const sb = {from:()=>({select:()=>({eq:(_,lemma)=>({
        maybeSingle:async()=>({data:lemma===cloud.dictionary_form ? cloud : null})
    })})})};
    const context = {japaneseGrammar:grammar,sb};
    runInNewContext(html.slice(start,end),context);
    assert.equal(await context.getVerbDictionaryEntry('押さえる'),cloud);
    assert.equal((await context.getVerbDictionaryEntry('抑える')).verb_class,'ichidan');
    assert.equal(await context.getVerbDictionaryEntry('走る'),null);
});
