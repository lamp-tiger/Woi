const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');

const html = readFileSync(join(__dirname, '../WOi.html'), 'utf8');
function section(start, end) {
    const a = html.indexOf(start), b = html.indexOf(end, a);
    assert.ok(a >= 0 && b > a, 'Missing import functions: ' + start);
    return html.slice(a, b);
}

// Run the page's actual parser and preview logic. No account, API or network required.
function importer(words = []) {
    const elements = {};
    const ctx = {
        words, wordsLoadFailed: false, currentLang: 'ja', MAX_AI_IMPORT_WORDS: Infinity, SUPPORTED_LANGUAGES: ['ja'],
        crypto: require('node:crypto'), lastAIUsage: {}, outputBudget: () => 100,
        document: { getElementById: id => elements[id] ||= {
            classList: { add() {} }, parentElement: { classList: { toggle() {} } }
        } },
        renderImportPreview: items => { ctx.accepted = items; },
        renderImportDiagnostics() {}, setAIStatus: msg => { ctx.status = msg; }
    };
    runInNewContext([
        section('function fixJapanesePrompt(', 'async function callAI('),
        section('function normalizeWordKey(', 'function duplicateKeepScore('),
        section('function extractWoiVerbJSON(', 'function renderImportPreview('),
        section('function showImportConfirm(', 'function hideImportConfirm(')
    ].join('\n'), ctx);
    return ctx;
}

const text = '① 食（た）べる\n原句：魚（さかな）を食（た）べた。\n例句：もう食（た）べた。\n原句翻译：吃了鱼。\n例句翻译：已经吃了。\n【WOI_VERBS_JSON】\n';
const verb = { surface_form:'食べた', dictionary_form:'食べる', reading:'たべた', source:'orig' };

test('Malformed verb appendix warns in preview and keeps complete vocabulary', () => {
    const app = importer();
    for (const raw of ['[{"surface_form":', '{}', JSON.stringify([null, verb])]) {
        const rows = app.parseAIImportWords(text + raw);
        app.showImportConfirm(rows);
        assert.match(app.status, /⚠ .*WOI_VERBS_JSON/);
        assert.equal(app.accepted[0].origCN, '吃了鱼。');
        assert.equal(app.accepted[0].verbData.length, raw.includes('食べた') ? 1 : 0);
    }
    assert.ok(!app.parseAIImportWords(text + '[]').verbWarning);
});

test('Plain and structured imports merge verb duplicates per sentence and keep the available reading', () => {
    const app = importer();
    const verbs = [{ ...verb, reading:'' }, verb, { ...verb, source:'gen' }];
    const rows = app.parseAIImportWords(text + JSON.stringify(verbs));
    const structured = app.parseAIImportWords(JSON.stringify({items:[{...rows[0], verbs}], verbs}));
    for (const batch of [rows, structured]) {
        assert.equal(batch[0].verbData.length, 2);
        assert.equal(batch[0].verbData[0].reading, 'たべた');
        assert.equal(batch[0].verbData[1].source, 'gen');
    }
});

test('AI and manual previews preserve distinct readings and ignore numbering, width and part-of-speech labels', async () => {
    const day = {word:'一日（いちにち）',origJP:'一日（いちにち）です。',genJP:'一日（いちにち）おき。',origCN:'一天。',genCN:'隔一天。'};
    const first = {...day,word:'一日（ついたち）',origJP:'一日（ついたち）です。',genJP:'一日（ついたち）だ。',origCN:'一号。',genCN:'是一号。'};
    const items = [day, first, {...day, word:'② 一日 (いちにち)（名詞）'}];
    const app = importer([day]);
    app.callAI = async () => JSON.stringify({items});
    const result = await app.extractImportSegments({
        source:'一日です。', prompt:'', lang:'ja', config:{},
        onProgress() {}, onUsage() {}, isCurrent:() => true
    });
    assert.equal(result.rows.length, 2);
    assert.equal(result.stats.duplicates, 1);
    assert.equal(result.stats.sourceWarnings, 0);
    app.showImportConfirm(items);
    assert.equal(app.accepted.length, 1);
    assert.equal(app.accepted[0].word, first.word);
});
