const test = require('node:test');
const assert = require('node:assert/strict');
const html = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'WOi.html'), 'utf8');
const source = html.slice(html.indexOf('function localDayStart('), html.indexOf('function getDailyStudyProgress('));
const {studyIntervals, studyPeriod, studyCalendarDays, todayStudySeconds, studyTotals} =
    new Function(source + '\nreturn {studyIntervals, studyPeriod, studyCalendarDays, todayStudySeconds, studyTotals};')();
const entry = (start_time, end_time, lang='ja') => ({start_time, end_time, lang});

test('midnight and overlapping languages keep source counts, not block counts', () => {
    const history = [entry('2026-12-31T23:45','2027-01-01T00:15'), entry('2027-01-01T00:10','2027-01-01T00:20','en')];
    const now = +new Date('2027-01-01T01:00');
    const all = studyIntervals(history, null, now);
    const days = studyCalendarDays(all, new Date(2026,11,31), new Date(2027,0,2));
    assert.deepEqual(days.map(d=>[d.seconds,d.sessions.length]), [[900,1],[1200,2]]);
    assert.equal(todayStudySeconds(history,null,now), 1200);
    assert.equal(studyPeriod(all).seconds, 2100);
    assert.equal(studyPeriod(studyIntervals(history,null,now,'ja')).seconds, 1800);
    assert.equal(studyPeriod(studyIntervals(history,null,now,'en')).seconds, 600);
    assert.equal(history[0].end_time, '2027-01-01T00:15');
});

test('rolling windows clip both ends and include a live timer only once', () => {
    const history = [entry('2026-12-01T23:55','2026-12-02T00:10'), entry('2026-12-24T23:50','2026-12-25T00:15'),
        entry('2026-12-31T00:05','2026-12-31T00:10'),entry('2026-12-31T01:00','2026-12-31T02:00')];
    const now = +new Date('2026-12-31T00:20');
    const active = entry('2026-12-31T00:08',null);
    assert.deepEqual(studyTotals(history, active, now),
        {todaySeconds:900,sevenSeconds:1800,thirtySeconds:3000,totalSeconds:3300,count:4});
});

test('calendar-day bins keep real elapsed time on both DST transitions', () => {
    const previous = process.env.TZ;
    try {
        process.env.TZ = 'America/New_York';
        for (const [month,day,hours] of [[2,8,23],[10,1,25]]) {
            const start = new Date(2026, month, day), end = new Date(2026, month, day+1);
            const bins = studyCalendarDays([[+start,+end]], start, end);
            assert.deepEqual(bins.map(d=>d.seconds), [hours*3600]);
        }
    } finally {
        if (previous === undefined) delete process.env.TZ;
        else process.env.TZ = previous;
    }
});
