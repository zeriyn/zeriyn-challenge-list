import { round, score } from './score.js';
import { supabase } from './supabase.js';

/**
 * Path to directory containing `_list.json` and all levels.
 */
const dir = new URL('../data/', import.meta.url).href.replace(/\/$/, '');

function normalizeName(value) {
    return String(value || '').trim().toLowerCase();
}

function approvedRecordsFor(levelName, approvedRecords) {
    return approvedRecords
        .filter((record) => normalizeName(record.level_name) === normalizeName(levelName))
        .map((record) => ({
            user: record.username,
            link: record.video_url,
            percent: Number(record.progress_percent),
            hz: Number(record.refresh_rate_hz),
        }));
}

async function fetchApprovedSubmissions() {
    try {
        const [levelResult, recordResult] = await Promise.all([
            supabase
                .from('level_submissions')
                .select('id, level_name, level_id, author, creators, verifier, verification_url, percent_to_qualify, password, submitted_at')
                .eq('status', 'approved')
                .order('submitted_at', { ascending: true }),
            supabase
                .from('record_submissions')
                .select('id, username, level_name, progress_percent, video_url, refresh_rate_hz, submitted_at')
                .eq('status', 'approved')
                .order('submitted_at', { ascending: true }),
        ]);

        if (levelResult.error) throw levelResult.error;
        if (recordResult.error) throw recordResult.error;

        return {
            levels: levelResult.data || [],
            records: recordResult.data || [],
        };
    } catch (error) {
        console.warn('Could not load approved Supabase submissions. Static list data will still load.', error);
        return { levels: [], records: [] };
    }
}

export async function fetchList() {
    try {
        const listResult = await fetch(dir + '/_list.json');
        if (!listResult.ok) {
            throw new Error('List request failed: HTTP ' + listResult.status);
        }

        const paths = await listResult.json();
        const staticEntries = await Promise.all(
            paths.map(async (path, rank) => {
                try {
                    const levelResult = await fetch(dir + '/' + path + '.json');
                    if (!levelResult.ok) {
                        throw new Error('HTTP ' + levelResult.status);
                    }

                    const level = await levelResult.json();
                    return [
                        {
                            ...level,
                            path,
                            records: Array.isArray(level.records)
                                ? [...level.records].sort((a, b) => b.percent - a.percent)
                                : [],
                        },
                        null,
                    ];
                } catch (error) {
                    console.error('Failed to load level #' + (rank + 1) + ' ' + path + '.', error);
                    return [null, path];
                }
            }),
        );

        const approved = await fetchApprovedSubmissions();
        const entries = staticEntries.map(([level, error]) => {
            if (!level) return [null, error];

            const addedRecords = approvedRecordsFor(level.name, approved.records);
            return [
                {
                    ...level,
                    records: [...(level.records || []), ...addedRecords].sort(
                        (a, b) => Number(b.percent) - Number(a.percent),
                    ),
                },
                null,
            ];
        });

        const existingNames = new Set(
            entries
                .filter(([level]) => level)
                .map(([level]) => normalizeName(level.name)),
        );
        const existingIds = new Set(
            entries
                .filter(([level]) => level)
                .map(([level]) => String(level.id)),
        );

        for (const submitted of approved.levels) {
            const normalizedName = normalizeName(submitted.level_name);
            const normalizedId = String(submitted.level_id);

            // Avoid adding a second copy if staff approved a level already in the static list.
            if (existingNames.has(normalizedName) || existingIds.has(normalizedId)) {
                continue;
            }

            const creators = Array.isArray(submitted.creators)
                ? submitted.creators
                : String(submitted.creators || '')
                    .split(',')
                    .map((creator) => creator.trim())
                    .filter(Boolean);

            entries.push([
                {
                    id: submitted.level_id,
                    name: submitted.level_name,
                    author: submitted.author,
                    creators,
                    verifier: submitted.verifier,
                    verification: submitted.verification_url,
                    percentToQualify: Number(submitted.percent_to_qualify || 0),
                    password: submitted.password || '',
                    records: approvedRecordsFor(submitted.level_name, approved.records)
                        .sort((a, b) => Number(b.percent) - Number(a.percent)),
                    path: 'approved-' + submitted.id,
                },
                null,
            ]);

            existingNames.add(normalizedName);
            existingIds.add(normalizedId);
        }

        return entries;
    } catch (error) {
        console.error('Failed to load list.', error);
        return null;
    }
}

export async function fetchEditors() {
    try {
        const editorsResults = await fetch(dir + '/_editors.json');
        if (!editorsResults.ok) throw new Error('Editors request failed.');
        return await editorsResults.json();
    } catch {
        return null;
    }
}

export async function fetchLeaderboard() {
    const list = await fetchList();

    const scoreMap = {};
    const errs = [];

    if (!list) {
        return [[], ['_list']];
    }

    list.forEach(([level, err], rank) => {
        if (err || !level) {
            errs.push(err);
            return;
        }

        const verifier = Object.keys(scoreMap).find(
            (u) => u.toLowerCase() === String(level.verifier || '').toLowerCase(),
        ) || level.verifier;
        if (verifier) {
            scoreMap[verifier] ??= {
                verified: [],
                completed: [],
                progressed: [],
            };

            scoreMap[verifier].verified.push({
                rank: rank + 1,
                level: level.name,
                score: score(rank + 1, 100, level.percentToQualify),
                link: level.verification,
            });
        }

        (level.records || []).forEach((record) => {
            const user = Object.keys(scoreMap).find(
                (u) => u.toLowerCase() === String(record.user || '').toLowerCase(),
            ) || record.user;

            if (!user) return;

            scoreMap[user] ??= {
                verified: [],
                completed: [],
                progressed: [],
            };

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

    const res = Object.entries(scoreMap).map(([user, scores]) => {
        const { verified, completed, progressed } = scores;
        const total = [verified, completed, progressed]
            .flat()
            .reduce((prev, cur) => prev + cur.score, 0);

        return {
            user,
            total: round(total),
            ...scores,
        };
    });

    return [res.sort((a, b) => b.total - a.total), errs];
}
