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
                <div class="list-search">
                    <input
                        v-model.trim="searchQuery"
                        type="search"
                        class="list-search-input"
                        placeholder="Search levels, creators, or verifiers..."
                        aria-label="Search levels"
                    />
                    <span v-if="searchQuery" class="list-search-count">{{ filteredList.length }} result{{ filteredList.length === 1 ? '' : 's' }}</span>
                </div>
                <div class="pointercrate-level-list" v-if="filteredList.length">
                    <article v-for="item in filteredList" :key="item.level?.id || item.level?.path || item.index" class="pointercrate-level-card" :class="{ 'pointercrate-error': !item.level }">
                        <p class="pointercrate-rank">{{ item.rank <= 150 && !item.level?.isLegacy ? '#' + item.rank : 'Legacy' }}</p>
                        <router-link v-if="item.level" class="pointercrate-level-link" :to="'/level/' + encodeURIComponent(item.level.id || item.level.path)">
                            <img v-if="thumbnail(item.level)" class="pointercrate-level-thumb" :src="thumbnail(item.level)" :alt="item.level.name + ' thumbnail'" loading="lazy" />
                            <div class="pointercrate-level-copy">
                                <h2>{{ item.level.name }}</h2>
                                <p>published by <strong>{{ item.level.author || 'Unknown' }}</strong></p>
                                <small>{{ score(item.rank, item.level.percentToQualify || 100, item.level.percentToQualify || 100).toFixed(2) }} ({{ item.level.percentToQualify || 100 }}%) — {{ score(item.rank, 100, item.level.percentToQualify || 100).toFixed(2) }} (100%) points</small>
                            </div>
                        </router-link>
                        <div v-else class="pointercrate-level-copy"><h2>Level unavailable</h2><small>{{ item.err }}</small></div>
                    </article>
                </div>
                <p v-else class="list-search-empty">No levels match "{{ searchQuery }}".</p>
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
    data: () => ({ list: [], searchQuery: '', settings: { editors: [], requirements: [] }, loading: true, store }),
    computed: {
        filteredList() {
            const query = this.searchQuery.toLocaleLowerCase();
            return (this.list || []).map(([level, err], index) => ({ level, err, index, rank: index + 1 }))
                .filter(({ level }) => {
                    if (!query) return true;
                    if (!level) return false;
                    const fields = [level.name, level.author, level.verifier, ...(level.creators || [])];
                    return fields.some((value) => String(value || '').toLocaleLowerCase().includes(query));
                });
        },
    },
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
