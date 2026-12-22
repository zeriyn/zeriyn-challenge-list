export default {
    props: {
        name: { type: String, default: '' },
        moderators: { type: Array, default: () => [] },
    },
    computed: {
        isModerator() {
            const target = String(this.name || '').trim().toLowerCase();
            return !!target && this.moderators.some((member) =>
                ['owner', 'admin', 'helper', 'trial', 'dev'].includes(String(member.role || '').toLowerCase()) &&
                String(member.name || '').trim().toLowerCase() === target
            );
        },
    },
    template: `
        <span class="zcl-member-name">
            {{ name }}<span v-if="isModerator" class="zcl-moderator-crown" title="ZCL Moderator" aria-label="ZCL Moderator">♛</span>
        </span>
    `,
};
