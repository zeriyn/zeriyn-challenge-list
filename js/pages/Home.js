export default {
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
        </main>
    `,
};
