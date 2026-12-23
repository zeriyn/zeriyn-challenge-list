import { round, score } from './score.js';
import { supabase } from './supabase.js';

const dir = new URL('../data/', import.meta.url).href.replace(/\/$/, '');

function normalizeName(value) {
    return String(value || '').trim().toLowerCase();
}

export async function fetchStaticList() {
    const response = await fetch(dir + '/_list.json');
    if (!response.ok) throw new Error('List request failed: HTTP ' + response.status);
    const paths = await response.json();

    return Promise.all(paths.map(async (path, rank) => {
        try {
            const response = await fetch(dir + '/' + path + '.json');
            if (!response.ok) throw new Error('HTTP ' + response.status);
            const level = await response.json();
            return [{ ...level, path, records: Array.isArray(level.records) ? [...level.records] : [] }, null];
        } catch (error) {
            console.error('Failed to load level #' + (rank + 1) + ' ' + path + '.', error);
            return [null, path];
        }
    }));
}

async function fetchApprovedSubmissions() {
    // Run all independent Supabase reads together instead of waiting through
    // multiple network round-trips before the list can render.
    const [levelResult, recordResult, managedRecordsResult] = await Promise.all([
        supabase.from('level_submissions')
            .select('id, level_name, level_id, author, creators, verifier, verification_url, percent_to_qualify, level_length, password, submitted_at, removed_from_list')
            .eq('status', 'approved')
            .eq('removed_from_list', false)
            .order('submitted_at', { ascending: true }),
        supabase.from('record_submissions')
            .select('id, username, level_name, progress_percent, video_url, refresh_rate_hz, submitted_at')
            .eq('status', 'approved').order('submitted_at', { ascending: true }),
        supabase.from('zcl_records')
            .select('id, level_id, level_name, username, progress_percent, video_url, refresh_rate_hz, mobile')
            .order('created_at', { ascending: true }),
    ]);

    if (levelResult.error) console.warn('Could not load approved level submissions.', levelResult.error);
    if (recordResult.error) console.warn('Could not load approved record submissions.', recordResult.error);

    let managedRecords = [];
    if (managedRecordsResult.error) {
        console.warn('Staff-managed records are unavailable until the staff-management migration is installed.', managedRecordsResult.error);
    } else {
        managedRecords = managedRecordsResult.data || [];
    }

    return {
        levels: levelResult.error ? [] : (levelResult.data || []),
        records: recordResult.error ? [] : (recordResult.data || []),
        managedRecords,
    };
}

// Reuse list data during quick navigation so pages don't repeat the same
// database reads. The short expiry keeps staff edits visible promptly.
let cachedListPromise = null;
let cachedListAt = 0;
export function fetchList() {
    if (cachedListPromise && Date.now() - cachedListAt < 15000) return cachedListPromise;
    cachedListAt = Date.now();
    cachedListPromise = loadList();
    return cachedListPromise;
}

function mapManagedLevel(row) {
    return {
        id: row.level_id,
        name: row.name,
        author: row.author || '',
        creators: Array.isArray(row.creators) ? row.creators : [],
        verifier: row.verifier || '',
        verification: row.verification_url || '',
        showcase: row.showcase_url || '',
        thumbnail: row.thumbnail_url || '',
        quote: row.quote || '',
        length: row.level_length || '',
        objects: row.object_count || '',
        difficulty: row.difficulty || '',
        version: row.version || '',
        song: row.song || '',
        percentToQualify: Number(row.percent_to_qualify || 100),
        password: row.password || '',
        path: 'managed-' + row.id,
        records: [],
        isLegacy: Boolean(row.is_legacy),
        dbId: row.id,
    };
}

async function loadList() {
    try {
        const [staticEntries, approved] = await Promise.all([
            fetchStaticList(),
            fetchApprovedSubmissions(),
        ]);

        let entries = staticEntries;
        let staffManagedListIsActive = false;
        try {
            const [managedResult, stateResult] = await Promise.all([
                supabase.from('zcl_list_entries').select('*').order('rank', { ascending: true }),
                supabase.from('zcl_site_settings').select('list_initialized').eq('id', true).maybeSingle(),
            ]);
            const initialized = !stateResult.error && stateResult.data?.list_initialized === true;
            if (initialized) {
                staffManagedListIsActive = true;
                entries = (managedResult.data || []).map((row) => [mapManagedLevel(row), null]);
            } else if (!managedResult.error && managedResult.data && managedResult.data.length > 0) {
                entries = managedResult.data.map((row) => [mapManagedLevel(row), null]);
            }
        } catch (error) {
            console.warn('Using the bundled list because the staff-managed list is unavailable.', error);
        }

        const knownNames = new Set(entries.filter(([level]) => level).map(([level]) => normalizeName(level.name)));
        const knownIds = new Set(entries.filter(([level]) => level).map(([level]) => String(level.id)));

        for (const submitted of approved.levels) {
            if (knownNames.has(normalizeName(submitted.level_name)) || knownIds.has(String(submitted.level_id))) continue;
            entries.push([{
                id: submitted.level_id,
                name: submitted.level_name,
                author: submitted.author || '',
                creators: Array.isArray(submitted.creators) ? submitted.creators : String(submitted.creators || '').split(',').map((v) => v.trim()).filter(Boolean),
                verifier: submitted.verifier || '',
                verification: submitted.verification_url || '',
                length: submitted.level_length || '',
                percentToQualify: Number(submitted.percent_to_qualify || 100),
                password: submitted.password || '',
                path: 'approved-' + submitted.id,
                records: [],
            }, null]);
            knownNames.add(normalizeName(submitted.level_name));
            knownIds.add(String(submitted.level_id));
        }

        const flatLevels = entries.filter(([level]) => level).map(([level]) => level);
        const allRecords = [
            ...approved.managedRecords.map((record) => ({
                user: record.username,
                link: record.video_url,
                percent: Number(record.progress_percent),
                hz: Number(record.refresh_rate_hz),
                mobile: Boolean(record.mobile),
                level_name: record.level_name,
                level_id: record.level_id,
            })),
            ...approved.records.map((record) => ({
                user: record.username,
                link: record.video_url,
                percent: Number(record.progress_percent),
                hz: Number(record.refresh_rate_hz),
                level_name: record.level_name,
            })),
        ];

        flatLevels.forEach((level) => {
            const records = [...(level.records || [])];
            const linked = allRecords.filter((record) =>
                (record.level_id && String(record.level_id) === String(level.id)) ||
                normalizeName(record.level_name) === normalizeName(level.name)
            );
            level.records = [...records, ...linked].sort((a, b) => Number(b.percent) - Number(a.percent));
        });

        return entries;
    } catch (error) {
        console.error('Failed to load list.', error);
        return null;
    }
}

async function loadSiteSettings() {
    const defaults = {
        editors: await fetchDefaultEditors(),
        requirements: [
            'Achieve the record without using hacks. FPS bypass is allowed up to 360 FPS.',
            'Play the exact level listed on the site. Check the level ID before submitting.',
            'Include source audio or clicks/taps. Edited audio alone does not count.',
            'Show a previous attempt and the full death animation before the completion, unless it is on the first attempt. Everyplay records are exempt.',
            'Show the player hitting the end wall.',
            'Do not use secret routes or bug routes.',
            'Do not use easy modes. Only the unmodified level qualifies.',
            'Legacy levels accept records for 24 hours after leaving the main list.',
        ],
        discord_url: '',
    };

    try {
        const { data, error } = await supabase.from('zcl_site_settings').select('editors, requirements, discord_url').eq('id', true).maybeSingle();
        if (error) throw error;
        if (!data) return defaults;
        return {
            editors: Array.isArray(data.editors) ? data.editors : defaults.editors,
            requirements: Array.isArray(data.requirements) ? data.requirements : defaults.requirements,
            discord_url: data.discord_url || '',
        };
    } catch (error) {
        console.warn('Using bundled site settings.', error);
        return defaults;
    }
}

let cachedSettingsPromise = null;
let cachedSettingsAt = 0;
export function fetchSiteSettings() {
    if (cachedSettingsPromise && Date.now() - cachedSettingsAt < 60000) return cachedSettingsPromise;
    cachedSettingsAt = Date.now();
    cachedSettingsPromise = loadSiteSettings();
    return cachedSettingsPromise;
}

async function fetchDefaultEditors() {
    try {
        const response = await fetch(dir + '/_editors.json');
        if (!response.ok) throw new Error('Editors request failed.');
        return await response.json();
    } catch {
        return [];
    }
}

export async function fetchEditors() {
    const settings = await fetchSiteSettings();
    return settings.editors;
}

export async function fetchLeaderboard() {
    const list = await fetchList();
    const scoreMap = {};
    const errs = [];

    if (!list) return [[], ['_list']];

    list.forEach(([level, err], rank) => {
        if (err || !level) {
            errs.push(err);
            return;
        }

        const verifier = Object.keys(scoreMap).find((u) => u.toLowerCase() === String(level.verifier || '').toLowerCase()) || level.verifier;
        if (verifier) {
            scoreMap[verifier] ??= { verified: [], completed: [], progressed: [] };
            scoreMap[verifier].verified.push({
                rank: rank + 1,
                level: level.name,
                score: score(rank + 1, 100, level.percentToQualify),
                link: level.verification,
            });
        }

        (level.records || []).forEach((record) => {
            const user = Object.keys(scoreMap).find((u) => u.toLowerCase() === String(record.user || '').toLowerCase()) || record.user;
            if (!user) return;
            scoreMap[user] ??= { verified: [], completed: [], progressed: [] };
            const { completed, progressed } = scoreMap[user];

            if (Number(record.percent) === 100) {
                completed.push({
                    rank: rank + 1,
                    level: level.name,
                    score: score(rank + 1, 100, level.percentToQualify),
                    link: record.link,
                });
                return;
            }

            progressed.push({
                rank: rank + 1,
                level: level.name,
                percent: Number(record.percent),
                score: score(rank + 1, Number(record.percent), level.percentToQualify),
                link: record.link,
            });
        });
    });

    const result = Object.entries(scoreMap).map(([user, scores]) => {
        const { verified, completed, progressed } = scores;
        const total = [verified, completed, progressed].flat().reduce((prev, cur) => prev + cur.score, 0);
        return { user, total: round(total), ...scores };
    });

    return [result.sort((a, b) => b.total - a.total), errs];
}
