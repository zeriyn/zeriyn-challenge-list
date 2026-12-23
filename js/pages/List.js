import { store } from "../main.js";
import { fetchSiteSettings, fetchList } from "../content.js";
import { score } from "../score.js";
import Spinner from "../components/Spinner.js";
import ModeratorName from "../components/ModeratorName.js";

function videoThumbnail(level) {
    if (level?.thumbnail) return level.thumbnail;
    const url = String(level?.showcase || level?.verification || '');
    const match = url.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|watch\?v=|shorts\/))([\w-]{11})/i);
    return match ? 'https://img.youtube.com/vi/' + match[1] + '/hqdefault.jpg' : '';
}

export default {
    components: { Spinner, ModeratorName },
    template: `
        <main v-if="loading"><Spinner /></main>
        <main v-else class="page-list page-list-pointercrate">
            <div class="list-container">
                <div class="pointercrate-level-list" v-if="list">
                    <article v-for="([level, err], i) in list" :key="level?.id || level?.path || i" class="pointercrate-level-card" :class="{ 'pointercrate-error': !level }">
                        <p class="pointercrate-rank">{{ i + 1 <= 150 && !level?.isLegacy ? '#' + (i + 1) : 'Legacy' }}</p>
                        <router-link v-if="level" class="pointercrate-level-link" :to="'/level/' + encodeURIComponent(level.id || level.path)">
                            <img v-if="thumbnail(level)" class="pointercrate-level-thumb" :src="thumbnail(level)" :alt="level.name + ' thumbnail'" loading="lazy" />
                            <div class="pointercrate-level-copy">
                                <h2>{{ level.name }}</h2>
                                <p>published by <strong>{{ level.author || 'Unknown' }}</strong></p>
                                <small>{{ score(i + 1, level.percentToQualify || 100, level.percentToQualify || 100).toFixed(2) }} ({{ level.percentToQualify || 100 }}%) — {{ score(i + 1, 100, level.percentToQualify || 100).toFixed(2) }} (100%) points</small>
                            </div>
                        </router-link>
                        <div v-else class="pointercrate-level-copy"><h2>Level unavailable</h2><small>{{ err }}</small></div>
                    </article>
                </div>
            </div>
            <aside class="meta-container">
                <div class="meta">
                    <div class="og"><p class="type-label-md">ZCL — Zeriyn's Challenge List</p></div>
                    <template v-if="settings.editors.length">
                        <h3>List Editors</h3>
                        <ol class="editors">
                            <li v-for="editor in settings.editors" :key="editor.name">
                                <a v-if="editor.link" class="type-label-lg link" target="_blank" :href="editor.link"><ModeratorName :name="editor.name" :moderators="settings.editors" /></a>
                                <p v-else><ModeratorName :name="editor.name" :moderators="settings.editors" /></p>
                            </li>
                        </ol>
                    </template>
                    <h3>Submission Requirements</h3>
                    <p v-for="(requirement, i) in settings.requirements" :key="i">{{ requirement }}</p>
                </div>
            </aside>
        </main>
    `,
    data: () => ({ list: [], settings: { editors: [], requirements: [] }, loading: true, store }),
    async mounted() {
        const [list, settings] = await Promise.all([fetchList(), fetchSiteSettings()]);
        this.list = list || [];
        this.settings = settings;
        this.loading = false;
    },
    methods: {
        thumbnail: videoThumbnail,
        score,
    },
};
