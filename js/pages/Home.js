export default {
    data() {
        return {
            changelogTab: 'classic',
            changelog: {
                classic: [
                    {
                        date: '12/22/2026',
                        entries: [
                            'Added a changelog panel to the main menu.',
                            'Refreshed the main menu styling to match the rest of the site.',
                            'Added quick links to the Zeriyn YouTube channel and Discord server.',
                        ],
                    },
                ],
                platformer: [],
            },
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
                    <div class="home-changelog-tabs" role="tablist" aria-label="Changelog game mode">
                        <span id="home-changelog-title" class="home-changelog-heading">CHANGELOG</span>
                        <button type="button" role="tab" :aria-selected="changelogTab === 'classic'" :class="{ active: changelogTab === 'classic' }" @click="changelogTab = 'classic'">CLASSIC</button>
                        <button type="button" role="tab" :aria-selected="changelogTab === 'platformer'" :class="{ active: changelogTab === 'platformer' }" @click="changelogTab = 'platformer'">PLATFORMER</button>
                    </div>
                    <div class="home-changelog-content" role="tabpanel">
                        <template v-if="changelog[changelogTab].length">
                            <article v-for="(group, index) in changelog[changelogTab]" :key="group.date + index" class="home-changelog-date-group">
                                <h3>{{ group.date }}</h3>
                                <ul>
                                    <li v-for="(entry, entryIndex) in group.entries" :key="entryIndex">{{ entry }}</li>
                                </ul>
                            </article>
                        </template>
                        <p v-else class="home-changelog-empty">No {{ changelogTab }} updates have been posted yet.</p>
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
