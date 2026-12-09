/* Woi Japanese grammar. Browser and Node use the same static rules. */
(function (root, factory) {
    const grammar = factory();
    if (typeof module === 'object' && module.exports) module.exports = grammar;
    else root.WoiJapaneseGrammar = grammar;
})(globalThis, () => {
    'use strict';

    const version = 8; // Also the namespace for persisted paths.
    const sources = Object.freeze({
        plain: 'https://www.coelang.tufs.ac.jp/modules/ja/gmod/courses/c01/lesson11/step1/explanation/038.html',
        te: 'https://www.coelang.tufs.ac.jp/mt/ja/gmod/contents/explanation/043.html',
        potential: 'https://www.coelang.tufs.ac.jp/mt/ja/gmod/contents/explanation/074.html',
        honorific: 'https://www.coelang.tufs.ac.jp/mt/ja/gmod/courses/c02/lesson48/step2/explanation/092.html',
        condition: 'https://www.coelang.tufs.ac.jp/mt/ja/gmod/contents/explanation/083.html',
        aspect: 'https://www.coelang.tufs.ac.jp/mt/ja/gmod/courses/c01/lesson12/step2/explanation/044.html',
        speech: 'https://www.coelang.tufs.ac.jp/mt/ja/gmod/contents/explanation/090.html',
        desire: 'https://coelang.tufs.ac.jp/mt/ja/gmod/contents_m/card/068.html',
        request: 'https://www.irodori.jpf.go.jp/assets/data/Grammar_all.pdf',
        teRequest: 'https://www.coelang.tufs.ac.jp/mt/ja/gmod/contents/explanation/056.html',
        negativeRequest: 'https://www.coelang.tufs.ac.jp/mt/ja/gmod/contents/explanation/060.html',
        negativeDeference: 'https://www.coelang.tufs.ac.jp/common/pdf/research_paper14/195.pdf#page=67',
        deference: 'https://marugoto.jpf.go.jp/assets/docs/teacher/resource/intermediate2/intermediate2_teaching_topic.pdf#page=97'
    });

    // Verified spellings used only after an exact cloud dictionary miss.
    const localLexemes = new Map(['押さえる','抑える','おさえる'].map(lemma => [
        lemma, Object.freeze({
            dictionary_form:lemma, reading:'おさえる', verb_class:'ichidan',
            source:'https://kotobank.jp/word/%E6%8A%BC%E3%81%88%E3%82%8B-452098'
        })
    ]));

    // Supplemental lexical entries for cases that cannot be disambiguated
    // reliably by spelling alone. This is lexical data, not special-case paths.
    for(const [lemma,reading,verb_class] of [
        ['ビビる','びびる','godan-ru'],['やりきる','やりきる','godan-ru'],
        ['取る','とる','godan-ru'],['座る','すわる','godan-ru'],['押し切る','おしきる','godan-ru'],
        ['知る','しる','godan-ru'],['帰る','かえる','godan-ru'],
        ['与える','あたえる','ichidan'],['信じる','しんじる','ichidan'],
        ['売りつける','うりつける','ichidan'],['応える','こたえる','ichidan'],
        ['欠ける','かける','ichidan'],['添える','そえる','ichidan'],
        ['耐える','たえる','ichidan'],['覚える','おぼえる','ichidan'],
        ['詰める','つめる','ichidan'],['辞める','やめる','ichidan'],
        ['逃げる','にげる','ichidan'],['食べる','たべる','ichidan'],
        ['出来る','できる','ichidan']
    ])localLexemes.set(lemma,Object.freeze({dictionary_form:lemma,reading,verb_class,source:'Woi supplemental lexicon'}));
    function lookupLocalLexeme(lemma) {
        return localLexemes.get(lemma) || null;
    }

    // Productive morphology must not depend on every lemma being registered.
    const godanClasses=Object.freeze({'う':'godan-u','く':'godan-ku','ぐ':'godan-gu','す':'godan-su','つ':'godan-tsu','ぬ':'godan-nu','ぶ':'godan-bu','む':'godan-mu','る':'godan-ru'});
    function candidateClasses(lemma){
        lemma=String(lemma||'').trim();
        if(!lemma)return [];
        if(lemma==='する')return ['suru'];
        if(lemma==='出来る')return ['ichidan'];
        if(lemma==='来る'||lemma==='くる'||/[てで]来る$/.test(lemma))return ['kuru'];
        if(lemma.endsWith('来る'))return ['kuru','ichidan','godan-ru'];
        if(lemma.endsWith('する')){
            const noun=lemma.slice(0,-2);
            return /[一-龯々ァ-ヶー]/.test(noun)?['suru']:['suru','godan-ru'];
        }
        const ending=lemma.slice(-1),g=godanClasses[ending];
        if(!g)return [];
        if(ending!=='る')return [g];
        const preceding=lemma.slice(-2,-1);
        if(/[あかがさざただなはばぱまゃやらわうくぐすずつづぬふぶぷむゅゆるおこごそぞとどのほぼぽもょよろを]$/.test(preceding))return [g];
        return ['godan-ru','ichidan'];
    }
    function classifyMissingLexeme(lemma,surface,evidence=[],exceptions=[]){
        const local=lookupLocalLexeme(lemma);
        const classes=local?[local.verb_class]:candidateClasses(lemma);
        const candidates=classes.map(verb_class=>({verb_class,analysis:analyze(lemma,surface,verb_class,exceptions)}));
        if(candidates.length<=1)return candidates;
        const matches=candidates.filter(c=>c.analysis.paths.length);
        if(matches.length===1)return matches;
        const pool=matches.length?matches:candidates;
        const uniqueEvidence=new Set();
        for(const observed of new Set(evidence.filter(x=>x&&x!==surface&&x!==lemma))){
            const compatible=classes.filter(cls=>analyze(lemma,observed,cls,exceptions).paths.length);
            if(compatible.length===1)uniqueEvidence.add(compatible[0]);
        }
        if(uniqueEvidence.size===1){const proven=pool.find(c=>uniqueEvidence.has(c.verb_class));if(proven)return [proven];}
        return pool;
    }

    // I, A, E and O labels are not input states. These rows encode actual allomorphs.
    const godan = {
        う: ['い','わ','え','お','って','った'],
        く: ['き','か','け','こ','いて','いた'],
        ぐ: ['ぎ','が','げ','ご','いで','いだ'],
        す: ['し','さ','せ','そ','して','した'],
        つ: ['ち','た','て','と','って','った'],
        ぬ: ['に','な','ね','の','んで','んだ'],
        ぶ: ['び','ば','べ','ぼ','んで','んだ'],
        む: ['み','ま','め','も','んで','んだ'],
        る: ['り','ら','れ','ろ','って','った']
    };

    // Keys are operations evaluated against a lexical class and its paradigm.
    // Slots: stem, negative, te, past, potential, passive, causative,
    // conditional, imperative, volitional, colloquial potential.
    const irregular = {
        する: ['し','しない','して','した','できる','される','させる','すれば','しろ','しよう'],
        来る: ['来','来ない','来て','来た','来られる','来られる','来させる','来れば','来い','来よう','来れる'],
        くる: ['き','こない','きて','きた','こられる','こられる','こさせる','くれば','こい','こよう','これる']
    };
    const honorificRu = new Set(['くださる','なさる','いらっしゃる','おっしゃる','下さる','為さる','仰る','ござる']);
    const slots = ['stem','negative','te','past','potential','passive','causative',
        'conditional','imperative','volitional','short-potential'];

    function paradigm(lemma, lexicalClass) {
        const ending = lemma.slice(-1);
        let base = lemma.slice(0, -1);
        let forms;
        if (lexicalClass?.startsWith('godan-') && Object.hasOwn(godan, ending)) {
            const [stem, a, e, o, regularTe, regularPast] = godan[ending];
            const iku = /行く$/.test(lemma) || ['いく','ゆく'].includes(lemma);
            forms = [stem, a+'ない', iku?'って':regularTe, iku?'った':regularPast,
                e+'る', a+'れる', a+'せる', e+'ば', e, o+'う'];
            if (honorificRu.has(lemma)) {
                forms[8] = 'い';
            }
            if (lemma === 'ある' || lemma === '有る' || lemma === '在る') {
                forms[1] = 'ない';
                forms[4] = forms[5] = forms[6] = undefined;
            }
        } else if (lexicalClass === 'ichidan' && ending === 'る') {
            forms = ['', 'ない','て','た','られる','られる','させる','れば','ろ','よう','れる'];
        } else if (lexicalClass === 'suru' || lexicalClass === 'kuru') {
            const suffix = lexicalClass === 'suru' ? 'する' : lemma.endsWith('来る') ? '来る' : 'くる';
            if (!lemma.endsWith(suffix)) return {};
            base = lemma.slice(0, -suffix.length);
            forms = irregular[suffix];
        } else {
            return {};
        }
        const result = Object.fromEntries(slots.flatMap((slot, index) =>
            forms[index] === undefined ? [] : [[slot, base + forms[index]]]));
        if (['ある','有る','在る'].includes(lemma)) result.negative = 'ない';
        return result;
    }

    const color = {
        te:'connective', 'negative-link':'connective', 'adjective-link':'connective',
        'negative-to-condition':'connective',
        verb:'verb', adjective:'adjective', negative:'adjective', polite:'noun', stem:'noun'
    };
    const rules = [];
    function add(id, input, output, layer, label, meaning, source, positive, negative, edit) {
        rules.push(Object.freeze({id, input, output, layer, label, meaning,
            source: sources[source], examples: Object.freeze({positive, negative}), edit: Object.freeze(edit)}));
    }
    const form = (id, output, layer, label, meaning, source, yes, no) =>
        add(id,'verb',output,layer,label,meaning,source,yes,no,{slot:id});
    const suffix = (id, input, output, layer, label, meaning, source, yes, no, from, to) =>
        add(id,input,output,layer,label,meaning,source,yes,no,{from,to});

    form('stem','stem','inflection','連用形','后接助动词或构成复合谓语','plain','書き','書くき');
    form('te','te','inflection','て形','连接或接补助动词','te','書いて','書きて');
    form('past','past','inflection','た形','普通形过去','plain','書いた','書きた');
    form('negative','negative','auxiliary','否定形','普通形非过去否定','plain','書かない','書くない');
    form('potential','verb','derivation','可能形','能力或可行性','potential','書ける','書きれる');
    form('passive','verb','derivation','受身形','被动','honorific','書かれる','書くれる');
    form('respect-passive','verb','derivation','尊敬（れる・られる）','抬高动作主体，需语境区分','honorific','書かれる','書きられる');
    form('causative','verb','derivation','使役形','使、让或允许','honorific','書かせる','書きさせる');
    form('short-potential','verb','colloquial','可能形（ら抜き）','口语可能','potential','食べれる','食べるれる');
    form('conditional','terminal','inflection','条件形','ば条件','condition','書けば','書くば');
    form('imperative','terminal','inflection','命令形','命令','plain','書け','書けろ');
    form('volitional','volitional','inflection','意向形','意向或提议','plain','書こう','書くよう');

    suffix('polite','stem','polite','auxiliary','ます形','礼貌体','plain','書きます','書くます','','ます');
    suffix('desiderative','stem','adjective','auxiliary','たい形','想做某事','desire','書きたい','書くたい','','たい');
    suffix('polite-past','polite','polite-end','inflection','丁寧過去形','礼貌体过去','plain','書きました','書きますた','ます','ました');
    suffix('polite-negative','polite','polite-negative','inflection','丁寧否定形','礼貌体非过去否定','plain','書きません','書きますない','ます','ません');
    suffix('polite-negative-past','polite-negative','polite-end','inflection','丁寧否定過去形','礼貌体过去否定','plain','書きませんでした','書きませんかった','','でした');
    suffix('polite-volitional','polite','terminal','inflection','丁寧意向形','礼貌体提议','plain','書きましょう','書きますよう','ます','ましょう');
    suffix('negative-past','negative','past','inflection','否定過去形','普通形过去否定','plain','書かなかった','書かないた','ない','なかった');
    suffix('polite-te','polite','polite-end','inflection','丁寧接続（まして）','礼貌体连接','plain','書きまして','書くまして','ます','まして');
    suffix('negative-te-even','adjective-link','terminal','syntax','譲歩（なくても）','即使不做','condition','書かなくても','書かなくてば','','も');
    suffix('stem-easy','stem','adjective','auxiliary','～やすい','容易做','plain','書きやすい','書くやすい','','やすい');
    suffix('stem-difficult','stem','adjective','auxiliary','～にくい','难以做','plain','書きにくい','書くにくい','','にくい');
    suffix('stem-command','stem','terminal','colloquial','命令（なさいの縮約）','口语指令','speech','書きな','書くなさい','','な');
    suffix('negative-zu','negative','negative-zu','inflection','否定（ず）','不做某事','plain','書かず','書くず','ない','ず');
    suffix('negative-zu-ni','negative-zu','terminal','connection','ずに','不做某事而…','plain','書かずに','書くずに','','に');
    suffix('appearance-stem','stem','adjective','auxiliary','様態（そう）','看起来将发生','plain','書きそう','書くそう','','そう');
    suffix('negative-te','negative','adjective-link','inflection','否定て形（なくて）','否定的连接，常见于原因','te','書かなくて','書かないて','ない','なくて');
    suffix('negative-conditional','negative','terminal','inflection','否定条件形','否定的ば条件','condition','書かなければ','書かないば','ない','なければ');
    suffix('negative-link','negative','negative-link','connection','ないで形','不做某事，或接否定请求','request','書かないで','書かなくで','','で');
    suffix('adjective-past','adjective','past','inflection','形容詞型・過去','形容词式过去','desire','書きたかった','書きたいた','い','かった');
    suffix('adjective-negative','adjective','negative','inflection','形容詞型・否定','形容词式否定','desire','書きたくない','書きたいない','い','くない');
    suffix('adjective-link','adjective','adjective-link','inflection','形容詞型・て形','形容词式连接','plain','書きたくて','書きたいて','い','くて');
    suffix('adjective-conditional','adjective','terminal','inflection','形容詞型・条件','形容词式ば条件','condition','書きたければ','書きたいば','い','ければ');
    suffix('adjective-adverb','adjective','terminal','inflection','形容詞型・連用','形容词式连用','plain','高く','高いく','い','く');

    for (const [lemma, lexicalClass, meaning, example] of [
        ['いる','ichidan','持续、习惯或结果状态','書いている'],
        ['みる','ichidan','尝试','書いてみる'],
        ['おく','godan-ku','事先准备或维持状态','書いておく'],
        ['しまう','godan-u','完成或遗憾','書いてしまう'],
        ['くれる','ichidan','他人为说话人一方做事','書いてくれる'],
        ['もらう','godan-u','接受他人的行动','書いてもらう'],
        ['あげる','ichidan','为他人做事','書いてあげる'],
        ['いただく','godan-ku','谦逊地接受他人的行动','書いていただく'],
        ['くださる','godan-ru','抬高为己方做事的人','書いてくださる'],
        ['いく','godan-ku','变化发展或朝远处继续','書いていく'],
        ['くる','kuru','变化发展到现在或朝近处继续','書いてくる'],
        ['ある','godan-ru','人为动作留下的状态','書いてある'],
        ['おる','godan-ru','持续或状态（方言、谦让）','書いておる']
    ]) {
        add('connector-'+lemma,'te','verb','connection','補助動詞：'+lemma,meaning,
            ['いただく','くださる'].includes(lemma)?'deference':'request',
            example,'書き'+lemma,{from:'', to:lemma, lexicalClass});
    }
    add('negative-link-itadaku','negative-link','verb','connection','補助動詞：いただく',
        '谦逊地请求对方省去某个动作','negativeDeference','書かないでいただく','書かなくていただく',
        {from:'',to:'いただく',lexicalClass:'godan-ku'});
    add('negative-link-iru','negative-link','verb','connection','補助動詞：いる',
        '保持不做某事的状态','aspect','書かないでいる','書かなくでいる',
        {from:'',to:'いる',lexicalClass:'ichidan'});
    for (const [id, from, to, lexicalClass, yes, no, meaning] of [
        ['short-iru-te','て','てる','ichidan','書いてる','書きてる','ている的口语缩约'],
        ['short-iru-de','で','でる','ichidan','読んでる','読みでる','でいる的口语缩约'],
        ['short-oku-te','て','とく','godan-ku','書いとく','書きとく','ておく的口语缩约'],
        ['short-oku-de','で','どく','godan-ku','読んどく','読みどく','でおく的口语缩约'],
        ['short-shimau-te','て','ちゃう','godan-u','書いちゃう','書きちゃう','てしまう的口语缩约'],
        ['short-shimau-de','で','じゃう','godan-u','読んじゃう','読みじゃう','でしまう的口语缩约'],
        ['short-oru-te','て','とる','godan-ru','書いとる','書きとる','ておる的口语缩约'],
        ['short-oru-de','で','どる','godan-ru','読んどる','読みどる','でおる的口语缩约']
    ]) {
        add(id,'te','verb','colloquial','口語の縮約',meaning,'speech',yes,no,{from,to,lexicalClass});
    }

    add('stem-makuru','stem','verb','connection','補助動詞：まくる','反复或大量地做某事','speech','書きまくる','書くまくる',{from:'',to:'まくる',lexicalClass:'godan-ru'});
    suffix('negative-command','verb','terminal','syntax','禁止（な）','不要做某事','request','書くな','書きな','','な');
    suffix('negative-link-request','te','terminal','syntax','依頼（てくれ）','要求别人做某事','request','書いてくれ','書きくれ','','くれ');
    add('volitional-attempt','volitional','verb','connection','意向形＋とする','试图或即将做某事','condition','書こうとする','書くようとする',{from:'',to:'とする',lexicalClass:'suru'});
    suffix('te-choudai','te','terminal','syntax','依頼（てちょうだい）','口语请求','request','書いてちょうだい','書きちょうだい','','ちょうだい');
    suffix('te-wa-short','te','terminal','colloquial','てはの縮約','ては的口语缩约','speech','書いちゃ','書きちゃ','て','ちゃ');
    suffix('de-wa-short','te','terminal','colloquial','ではの縮約','では的口语缩约','speech','読んじゃ','読みじゃ','で','じゃ');
    for(const ending of ['ん','んだし','んねん','んすか','んすよ']){
        suffix('contracted-iru-explain-'+ending,'te','terminal','colloquial','ている＋説明の縮約','持续状态加说明的口语缩约','speech','書いて'+ending,'書き'+ending,'',ending);
    }
    for(const input of ['verb','past','negative'])for(const ending of ['んだけど','んだし','んすか','んすよ']){
        suffix('explanation-'+input+'-'+ending,input,'terminal','colloquial','説明・口語','解释或缓和语气','speech','書いた'+ending,'書き'+ending,'',ending);
    }
    suffix('te-request','te','terminal','syntax','依頼（てください）','礼貌请求','teRequest','連絡してください','連絡しください','','ください');
    suffix('negative-request','negative-link','terminal','syntax','否定依頼','请勿做某事','negativeRequest','書かないでください','書かなくてください','','ください');
    suffix('negative-request-casual','negative-link','terminal','syntax','否定依頼（口語）','句末ないで可以是口语否定请求，需语境判断','request','書かないで','書かなくで','','');
    suffix('past-conditional','past','terminal','syntax','条件（たら）','事件成立后的条件','condition','書いたら','書くたら','','ら');
    suffix('past-list','past','terminal','syntax','例示（たり）','列举动作或状态','request','書いたり','書くたり','','り');
    suffix('permission','te','adjective','syntax','許可（てもいい）','许可或容许','request','書いてもいい','書きもいい','','もいい');
    suffix('prohibition','te','negative','syntax','禁止（てはいけない）','不允许做某事','request','書いてはいけない','書きはいけない','','はいけない');
    suffix('wish-for-action','te','adjective','syntax','希望（てほしい）','希望对方或他人做某事','request','書いてほしい','書きほしい','','ほしい');
    suffix('obligation','negative','terminal','syntax','義務（なければならない）','必须做某事','request','書かなければならない','書くなければならない','ない','なければならない');
    suffix('short-obligation','negative','terminal','colloquial','義務（なきゃ）','省略后半句的口语义务表达','speech','書かなきゃ','書くなきゃ','ない','なきゃ');
    suffix('negative-to-condition','negative','negative-to-condition','connection','否定条件（ないと）',
        '如果不做某事','condition','書かないと','書くないと','','と');
    for (const ending of ['いけない','いけません']) {
        suffix('to-obligation-'+ending,'negative-to-condition','obligation-end','syntax','義務（ないと'+ending+'）',
            '不做就不行，表示必须做','request','書かないと'+ending,'書くと'+ending,'',ending);
    }
    suffix('obligation-ne','obligation-end','terminal','syntax','終助詞（ね）',
        '向听者确认或寻求共识','request','書かないといけませんね','書かないねといけません','','ね');
    for (const input of ['verb','negative','past','adjective']) {
        suffix('supposition-'+input,input,'question-base','syntax','推量・丁寧（でしょう）','礼貌推量，或缓和提问','deference',
            {verb:'書く',negative:'書かない',past:'書いた',adjective:'書きたい'}[input]+'でしょう','書きましてでしょう','','でしょう');
    }
    for (const input of ['question-base','polite','polite-negative','polite-end']) {
        suffix('question-'+input,input,'terminal','syntax','疑問（か）','提问，结合受益表达可构成委婉请求','deference',
            { 'question-base':'書いていただけないでしょうか',polite:'書いていただけますか',
                'polite-negative':'書いていただけませんか','polite-end':'書きましたか' }[input],
            '書きか','','か');
    }
    for (const input of ['adjective','negative','past']) {
        // Past verbs are not eligible. The engine checks the inflection family.
        suffix('adjective-polite-'+input,input,'polite-end','syntax','形容詞型・丁寧','形容词式礼貌体','desire',
            {adjective:'書きたいです',negative:'書かないです',past:'書きたかったです'}[input],'書いたです','','です');
    }
    add('honorific-ni-naru','stem','verb','derivation','尊敬（お／ご…になる）','抬高动作主体','honorific','お読みになる','お読むになる',
        {honorific:'になる', lexicalClass:'godan-ru'});
    add('humble-suru','stem','verb','derivation','謙譲（お／ご…する）','谦逊地表达己方动作','honorific','ご連絡する','ご連絡しする',
        {honorific:'する',lexicalClass:'suru'});
    add('humble-itasu','stem','verb','derivation','謙譲（お／ご…いたす）','谦逊、郑重地表达己方动作','honorific','ご連絡いたす','ご連絡しいたす',
        {honorific:'いたす',lexicalClass:'godan-su'});
    add('honorific-request','stem','terminal','syntax','依頼（お／ご…ください）','礼貌请求','honorific','ご連絡ください','ご連絡しください',
        {honorific:'ください'});

    add('dictionary','lexicon','verb','lexicon','辞書形','词典收录形式','plain','書く','書くる',{});
    const dictionaryRule = rules.at(-1);
    const derivations = new Set(['potential','short-potential','passive','respect-passive','causative']);
    const rootForm = (lemma, lexicalClass) => ({
        surface:lemma, type:lexicalClass === 'i-adjective' ? 'adjective' : 'verb',
        lexicalClass:lexicalClass === 'ichidan-derived' ? 'ichidan' : lexicalClass,
        prefix:'', root:true, adjectiveFamily:lexicalClass === 'i-adjective', voice:''
    });

    function node(rule, state) {
        return {
            functionName:rule.id, surface:state.surface, outputClass:state.type,
            property:color[state.type] || 'terminal',
            label:rule.id.startsWith('question-') && state.requestCandidate ? '婉曲な依頼（疑問形）' : rule.label,
            meaning:rule.meaning, layer:rule.layer
        };
    }

    function editMatch(rule, state, forms, exception) {
        const edit = rule.edit;
        if (exception && typeof exception.result === 'string' && exception.result) {
            return exception.result;
        }
        if(rule.id==='negative-zu'&&state.lexicalClass==='suru'&&state.surface.endsWith('しない'))return state.surface.slice(0,-3)+'せず';
        if (edit.slot) return forms[rule.id === 'respect-passive' ? 'passive' : edit.slot];
        if (rule.id === 'polite' && honorificRu.has(state.headLemma)) {
            return state.surface.slice(0,-1)+'います';
        }
        if (edit.honorific) {
            if (!state.root || ['する','来る','くる','いる','見る','みる'].includes(state.lemma)) return null;
            return state.lexicalClass === 'suru'
                ? 'ご' + state.lemma.slice(0,-2) + edit.honorific
                : 'お' + state.surface + edit.honorific;
        }
        if (!state.surface.endsWith(edit.from)) return null;
        const base = state.surface.slice(0,state.surface.length-edit.from.length);
        // いい inflects with よ, while かっこいい retains its lexical prefix.
        const adjBase = state.type === 'adjective' && edit.from === 'い' &&
            state.surface.endsWith('いい') ? base.slice(0,-1)+'よ' : base;
        return adjBase + edit.to;
    }

    const exceptionTypes = {
        'ichidan-derived':'verb', 'connector-verb':'verb',
        terminal:'terminal', te:'te', negative:'negative', polite:'polite'
    };
    function children(state, exceptions) {
        const local = state.surface.slice(state.prefix.length);
        const forms = state.type === 'verb' ? paradigm(local,state.lexicalClass) : {};
        const output = [];
        for (const rule of rules) {
            if (rule.input !== state.type) continue;
            // The dedicated request rule already accounts for Vてください.
            if (rule.id === 'imperative' && state.prefix && local === 'くださる') continue;
            if (rule.id === 'negative-link' && !state.verbalNegative) continue;
            const voice = derivations.has(rule.id);
            if (voice && state.voice && !(state.voice === 'causative' &&
                ['passive','potential'].includes(rule.id))) continue;
            if (rule.id.startsWith('adjective-polite-') && !state.adjectiveFamily) continue;
            const exception = state.root ? exceptions.get(rule.id) : null;
            const input = rule.edit.slot ? {...state,surface:local} : state;
            const edited = editMatch(rule,input,forms,exception);
            if (!edited) continue;
            const surface = rule.edit.slot ? state.prefix + edited : edited;
            const type = exception && Object.hasOwn(exceptionTypes,exception.output_class)
                ? exceptionTypes[exception.output_class] : rule.output;
            const lexicalClass = rule.edit.lexicalClass || (voice ? 'ichidan' : state.lexicalClass);
            let prefix = state.prefix;
            if (rule.edit.lexicalClass && !rule.edit.honorific) {
                prefix = state.surface.slice(0,state.surface.length-rule.edit.from.length);
            }
            const next = {surface,type,prefix,lexicalClass,root:state.root && rule.id==='stem',
                headLemma:type === 'verb' ? surface.slice(prefix.length) : state.headLemma || local,
                lemma:state.lemma, voice:voice?rule.id:rule.edit.lexicalClass?'':state.voice,
                requestCandidate:rule.edit.lexicalClass ? false : state.requestCandidate ||
                    (rule.id==='potential' && state.prefix && ['いただく','もらう'].includes(local)),
                verbalNegative:rule.id==='negative',
                adjectiveFamily:type==='adjective' || type==='negative' || (type==='past' && state.adjectiveFamily)};
            output.push({next,node:node(rule,next)});
        }
        return output;
    }

    function exceptionMap(exceptions) {
        return new Map(exceptions.map(ex => [ex.function_name,ex]));
    }

    function preview(lemma, lexicalClass, exceptions = []) {
        const initial = {...rootForm(lemma,lexicalClass),lemma};
        const overrides = exceptionMap(exceptions);
        const direct = children(initial,overrides);
        const stem = direct.find(item => item.node.functionName === 'stem');
        const stemForms = stem ? children(stem.next,overrides)
            .filter(item => ['polite','desiderative'].includes(item.node.functionName)) : [];
        return [node(dictionaryRule, initial),
            ...[...direct,...stemForms].map(item => item.node)];
    }

    function stablePrefix(state) {
        if (state.type === 'verb') {
            const local = state.surface.slice(state.prefix.length);
            if (['ある','有る','在る'].includes(local)) return state.prefix;
            const cut = ['suru','kuru'].includes(state.lexicalClass) ? 2 : 1;
            return state.surface.slice(0,Math.max(state.prefix.length,state.surface.length-cut));
        }
        const mutableTail = {te:1, negative:state.lexicalClass==='suru'&&state.surface.endsWith('しない')?3:2, adjective:state.surface.endsWith('いい')?2:1,
            polite:2, stem:honorificRu.has(state.headLemma)?1:0};
        return state.surface.slice(0,state.surface.length-(mutableTail[state.type] || 0));
    }

    function analyze(lemma, target, lexicalClass, exceptions = []) {
        const initial = {...rootForm(lemma,lexicalClass),lemma};
        const overrides = exceptionMap(exceptions);
        const paths = [];
        const queue = [{state:initial,path:[]}];
        const MAX_STATES = 6000;
        // Prefix is the already attached portion to the left of the inflecting head.
        // Suffixes may change, so equality and literal-prefix checks on the full form
        // would wrongly prune paths such as いただく → いただける → いただけない.
        for (let i = 0; i < queue.length; i++) {
            if (i >= MAX_STATES) return {status:'limit', paths:[]};
            const {state,path} = queue[i];
            const contractedIruStem = state.type === 'stem' && path.at(-2)?.functionName.startsWith('short-iru-');
            if (state.surface === target && !contractedIruStem) {
                paths.push(path.length ? path : [node(dictionaryRule,initial)]);
            }
            if (path.length >= 12 || state.surface.length > target.length + 4) continue;
            for (const child of children(state,overrides)) {
                const next = child.next;
                const canContinue = next.type !== 'terminal' &&
                    (target.startsWith(stablePrefix(next)) ||
                        (next.root && next.type === 'stem' &&
                            (/^[おご]/.test(target) || overrides.size > 0)));
                if (next.surface === target || canContinue) queue.push({state:next,path:[...path,child.node]});
            }
        }
        return {status:paths.length > 1 ? 'ambiguous' : paths.length ? 'matched' : 'unknown', paths};
    }

    return Object.freeze({version,sources,rules:Object.freeze(rules),preview,analyze,lookupLocalLexeme,candidateClasses,classifyMissingLexeme});
});
