import { fetchList } from '../content.js';

export default {
    data: () => ({ levelCount: 0 }),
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
            <div class="home-stat-strip">
                <div><strong>{{ levelCount }}</strong><span>Ranked levels</span></div>
                <div><strong>Community</strong><span>Driven placements</span></div>
                <div><strong>Open</strong><span>Record submissions</span></div>
            </div>
            <section class="home-github-section">
                <div class="home-github-action">
                    <a href="https://github.com/zeriyn/zeriyn-challenge-list" target="_blank" rel="noopener noreferrer">◉ &nbsp; View the repository</a>
                </div>
                <div class="home-github-copy">
                    <p class="home-eyebrow">BUILT AROUND THE COMMUNITY</p>
                    <h2>Get involved with ZCL</h2>
                    <p>Have a new level to submit, a record to verify, or feedback about a placement? Head to the submissions and opinions pages to help the list grow.</p>
                    <router-link to="/submit">Contribute to the list <span aria-hidden="true">→</span></router-link>
                </div>
            </section>
            <div class="home-bottom-strip">
                <span>Community powered</span><span>Geometry Dash challenges</span><span>Made for players</span>
            </div>
        </main>
    `,
    async mounted() {
        try {
            const list = await fetchList();
            this.levelCount = (list || []).filter(item => item && item[0]).length;
        } catch (error) {
            console.warn('Could not load the ranked level count.', error);
        }
    },
};
