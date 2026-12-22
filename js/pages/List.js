import { store } from "../main.js";
import { embed, getYoutubeIdFromUrl, getThumbnailFromId } from "../util.js";
import { score } from "../score.js";
import { localize } from "../util.js";
import { fetchSiteSettings, fetchList } from "../content.js";

import Spinner from "../components/Spinner.js";
import LevelAuthors from "../components/List/LevelAuthors.js";

const roleIconMap = {
    owner: "crown",
    admin: "user-gear",
    helper: "user-shield",
    dev: "code",
    trial: "user-lock",
};

export default {
    components: { Spinner, LevelAuthors },
    template: `
        <main v-if="loading">
            <Spinner></Spinner>
        </main>
        <main v-else class="page-list">
            <div class="list-container">
                <table class="list" v-if="list">
                    <tr v-for="([level, err], i) in list" :key="level?.id || level?.path || i"
                        class="ranking-row" :class="{ active: selected === i, error: !level }">
                        <td class="rank">
                            <p v-if="i + 1 <= 150 && !level?.isLegacy" class="type-label-lg">#{{ i + 1 }}</p>
                            <p v-else class="type-label-lg">Legacy</p>
                        </td>
                        <td class="level">
                            <button @click="selected = i" :disabled="!level">
                                <img v-if="level && thumbnail(level)" class="ranking-thumbnail"
                                    :src="thumbnail(level)" :alt="level.name + ' video thumbnail'" loading="lazy" />
                                <span v-else class="ranking-thumbnail ranking-thumbnail-empty">▶</span>
                                <span class="ranking-info">
                                    <strong class="ranking-name">{{ level?.name || ('Error (' + err + '.json)') }}</strong>
                                    <span class="ranking-meta">
                                        <span><b>{{ level ? (level.percentToQualify ?? 100) + '%' : '—' }}</b> list %</span>
                                        <span><b>{{ level ? localize(score(i + 1, 100, level.percentToQualify)) : '—' }}</b> points</span>
                                        <span class="ranking-publisher"><b>{{ level?.author || 'Unknown' }}</b> publisher</span>
                                    </span>
                                </span>
                            </button>
                        </td>
                    </tr>
                </table>
            </div>
            <div class="level-container">
                <div class="level" v-if="level">
                    <h1>{{ level.name }}</h1>
                    <LevelAuthors :author="level.author" :creators="level.creators" :verifier="level.verifier"></LevelAuthors>
                    <iframe class="video" id="videoframe" :src="video" frameborder="0"></iframe>
                    <ul class="stats">
                        <li><div class="type-title-sm">Points when completed</div><p>{{ score(selected + 1, 100, level.percentToQualify) }}</p></li>
                        <li><div class="type-title-sm">ID</div><p>{{ level.id }}</p></li>
                        <li><div class="type-title-sm">Password</div><p>{{ level.password || 'Free to Copy' }}</p></li>
                    </ul>
                    <h2>Records</h2>
                    <p v-if="level.isLegacy">This level is on the Legacy List.</p>
                    <p v-else-if="selected + 1 <= 75"><strong>{{ level.percentToQualify }}%</strong> or better to qualify</p>
                    <p v-else-if="selected + 1 <= 150"><strong>100%</strong> or better to qualify</p>
                    <p v-else>This level does not accept new records.</p>
                    <table class="records">
                        <tr v-for="record in level.records" class="record">
                            <td class="percent"><p>{{ record.percent }}%</p></td>
                            <td class="user"><a :href="'#/profile/' + encodeURIComponent(record.user)" class="type-label-lg">{{ record.user }}</a> <a :href="record.link" target="_blank" rel="noopener noreferrer">Proof</a></td>
                            <td class="mobile"><img v-if="record.mobile" :src="'/assets/phone-landscape' + (store.dark ? '-dark' : '') + '.svg'" alt="Mobile"></td>
                            <td class="hz"><p>{{ record.hz }}Hz</p></td>
                        </tr>
                    </table>
                </div>
                <div v-else class="level" style="height: 100%; justify-content: center; align-items: center;">
                    <p>(ノಠ益ಠ)ノ彡┻━┻</p>
                </div>
            </div>
            <div class="meta-container">
                <div class="meta">
                    <div class="errors" v-show="errors.length > 0">
                        <p class="error" v-for="error of errors">{{ error }}</p>
                    </div>
                    <div class="og"><p class="type-label-md">Website layout made by <a href="https://tsl.pages.dev/" target="_blank">TheShittyList</a></p></div>
                    <template v-if="settings.editors.length">
                        <h3>List Editors</h3>
                        <ol class="editors">
                            <li v-for="editor in settings.editors" :key="editor.name">
                                <a v-if="editor.link" class="type-label-lg link" target="_blank" :href="editor.link">{{ editor.name }}</a>
                                <p v-else>{{ editor.name }}</p>
                            </li>
                        </ol>
                    </template>
                    <h3>Submission Requirements</h3>
                    <p v-for="(requirement, i) in settings.requirements" :key="i">{{ requirement }}</p>
                </div>
            </div>
        </main>
    `,
    data: () => ({
        list: [],
        settings: { editors: [], requirements: [] },
        loading: true,
        selected: 0,
        errors: [],
        roleIconMap,
        store
    }),
    computed: {
        level() {
            return this.list[this.selected]?.[0] || null;
        },
        video() {
            if (!this.level) return '';
            return embed(this.level.showcase || this.level.verification);
        },
    },
    async mounted() {
        const [list, settings] = await Promise.all([fetchList(), fetchSiteSettings()]);
        this.list = list || [];
        this.settings = settings;
        if (!list) {
            this.errors = ["Failed to load list. Retry in a few minutes or notify list staff."];
        } else {
            this.errors.push(...list.filter(([_, err]) => err).map(([_, err]) => `Failed to load level. (${err}.json)`));
        }
        this.loading = false;
    },
    methods: {
        embed, score, localize,
        thumbnail(level) {
            const videoUrl = level.showcase || level.verification || "";
            const videoId = getYoutubeIdFromUrl(videoUrl);
            return level.thumbnail || (videoId ? getThumbnailFromId(videoId) : "");
        },
    },
};
