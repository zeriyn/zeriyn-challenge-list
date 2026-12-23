export default {
    data() {
        return {
            changelog: [
                {
                    date: '12/21/2026',
                    entries: [
                        'MELTDOWN was raised from #1493 to #1480, above The Flawless and below Schizophrenia.',
                        'Silverstone Hills was lowered from #1332 to #1356, above Red World Rebirth and below ILOVECYAN.',
                    ],
                },
                {
                    date: '12/20/2026',
                    entries: [
                        'Astral Divinity was lowered from #611 to #616, above Static Ignition and below Glitched Memories.',
                    ],
                },
            ],
        };
    },
    template: `
        <main class="home-page">
            <section class="home-hero">
                <div class="home-hero-inner">
                    <p class="home-eyebrow">ZERIYN'S CHALLENGE LIST</p>
                    <h1>ZCL</h1>
                    <h2>The Geometry Dash Challenge List</h2>
                    <p class="home-intro">A community-driven ranking of Geometry Dash's hardest challenges. Explore placements, check player records, and follow the latest list activity.</p>
                    <router-link class="home-primary-button" to="/list">View the List <span aria-hidden="true">➜</span></router-link>
                    <div class="home-shortcuts">
                        <router-link to="/list"><span class="home-shortcut-icon">☷</span><strong>Ranking</strong><small>Browse the list</small></router-link>
                        <router-link to="/leaderboard"><span class="home-shortcut-icon">◉</span><strong>Leaderboard</strong><small>Player standings</small></router-link>
                        <router-link to="/opinions"><span class="home-shortcut-icon">✎</span><strong>Opinions</strong><small>Community placements</small></router-link>
                        <router-link to="/submit"><span class="home-shortcut-icon">＋</span><strong>Submissions</strong><small>Submit a level or record</small></router-link>
                    </div>
                </div>
            </section>

            <section class="home-changelog-section" aria-labelledby="home-changelog-title">
                <div class="home-changelog-panel">
                    <div class="home-changelog-header">
                        <span id="home-changelog-title" class="home-changelog-heading">CHANGELOG</span>
                        <span class="home-changelog-subtitle">LEVEL PLACEMENTS &amp; MOVEMENTS</span>
                    </div>
                    <div class="home-changelog-content" role="region" aria-labelledby="home-changelog-title">
                        <template v-if="changelog.length">
                            <article v-for="(group, index) in changelog" :key="group.date + index" class="home-changelog-date-group">
                                <h3>{{ group.date }}</h3>
                                <ul>
                                    <li v-for="(entry, entryIndex) in group.entries" :key="entryIndex">{{ entry }}</li>
                                </ul>
                            </article>
                        </template>
                        <p v-else class="home-changelog-empty">No level placements or movements have been posted yet.</p>
                    </div>
                </div>
            </section>

            <section class="home-social-section">
                <div class="home-social-heading">
                    <p class="home-eyebrow">STAY CONNECTED</p>
                    <h2>Join the Zeriyn community</h2>
                    <p>Follow along on YouTube and join the Discord server to chat, get updates, and connect with other players.</p>
                </div>
                <div class="home-social-cards">
                    <a class="home-social-card home-youtube-card" href="https://www.youtube.com/@xZeriyn" target="_blank" rel="noopener noreferrer">
                        <span class="home-social-icon" aria-hidden="true">▶</span>
                        <span class="home-social-card-copy"><strong>YouTube</strong><small>Watch videos and keep up with Zeriyn.</small></span>
                        <span class="home-social-arrow" aria-hidden="true">↗</span>
                    </a>
                    <a class="home-social-card home-discord-card" href="https://discord.gg/cfjtYh78k" target="_blank" rel="noopener noreferrer">
                        <span class="home-social-icon" aria-hidden="true">☁</span>
                        <span class="home-social-card-copy"><strong>Discord</strong><small>Join the community and talk Geometry Dash.</small></span>
                        <span class="home-social-arrow" aria-hidden="true">↗</span>
                    </a>
                </div>
            </section>
        </main>
    `,
};
