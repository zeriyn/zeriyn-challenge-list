import { supabase } from '../supabase.js';
import { fetchList } from '../content.js';
const norm = (v) => String(v || '').trim().toLowerCase();
export default {
 data: () => ({ loading:true, busy:false, user:null, gdUsername:'', eligibleLevels:[], opinions:[], selectedLevelId:'', placement:'', opinion:'', message:'', isError:false }),
 template:`
 <main class="page-submissions"><section class="submission-shell opinions-shell">
 <div class="submission-heading"><p class="submission-kicker">COMMUNITY VOTING</p><h1>Level Opinions</h1><p>Share where you think a level belongs. Only players with an approved completion or qualifying record can submit an opinion.</p></div>
 <div v-if="loading" class="admin-loading">Loading opinions...</div>
 <div v-else-if="!user" class="submission-form"><h2>Log in to give an opinion</h2><p class="form-description">A ZCL account and linked Geometry Dash username are required.</p><router-link class="submission-button" to="/account">Log In / Sign Up</router-link></div>
 <template v-else>
 <section class="submission-form"><h2>Submit an opinion</h2><p class="form-description">You can submit one opinion per eligible level and update it later.</p>
 <p v-if="!gdUsername" class="admin-notice">Add your Geometry Dash username on your Profile page first.</p>
 <p v-else-if="!eligibleLevels.length" class="admin-notice">No eligible levels found. You need an approved completion or an approved record at the level's qualifying percentage.</p>
 <form v-else @submit.prevent="submitOpinion">
 <label>Level<select v-model="selectedLevelId" required><option value="" disabled>Select an eligible level</option><option v-for="level in eligibleLevels" :key="level.id" :value="level.id">{{ level.name }}</option></select></label>
 <label>Suggested placement<input v-model="placement" type="number" min="1" step="1" placeholder="e.g. 42" required /></label>
 <label>Reasoning<textarea v-model.trim="opinion" rows="4" maxlength="800" required placeholder="Explain why you think it belongs there..."></textarea></label>
 <div v-if="message" class="submission-message" :class="{error:isError}">{{ message }}</div>
 <button class="submission-button" type="submit" :disabled="busy">{{ busy ? 'Submitting...' : 'Submit Opinion' }}</button>
 </form></section>
 <section class="submission-form opinions-results"><h2>Community opinions</h2><p class="form-description">Suggested placements and player reasoning.</p>
 <p v-if="!groupedOpinions.length" class="admin-empty">No opinions have been submitted yet.</p>
 <article v-for="group in groupedOpinions" :key="group.level_id" class="admin-submission-card"><div class="admin-card-heading"><h3>{{ group.level_name }}</h3><span class="admin-status">{{ group.items.length }} opinion{{group.items.length===1?'':'s'}}</span></div>
 <p class="opinions-average">Average suggested placement: <strong>#{{ group.average }}</strong></p>
 <div v-for="item in group.items" :key="item.id" class="opinion-entry"><p><strong>{{ item.gd_username }}</strong> suggests <strong>#{{ item.placement }}</strong></p><p>{{ item.opinion }}</p><small>{{ new Date(item.updated_at || item.created_at).toLocaleString() }}</small></div>
 </article></section></template></section></main>`,
 computed:{ groupedOpinions(){const groups=new Map();for(const item of this.opinions){const key=String(item.level_id||item.level_name);if(!groups.has(key))groups.set(key,{level_id:key,level_name:item.level_name,items:[]});groups.get(key).items.push(item);}return [...groups.values()].map(g=>({...g,average:Math.round(g.items.reduce((s,x)=>s+Number(x.placement),0)/g.items.length)})).sort((a,b)=>a.level_name.localeCompare(b.level_name));}},
 async mounted(){await this.load();},
 methods:{
 async load(){this.loading=true;try{const [sessionResult,list,opResult]=await Promise.all([supabase.auth.getSession(),fetchList(),supabase.from('zcl_level_opinions').select('*').order('created_at',{ascending:false})]);if(sessionResult.error)throw sessionResult.error;if(opResult.error)throw opResult.error;this.user=sessionResult.data.session?.user||null;this.opinions=opResult.data||[];if(this.user){const {data,error}=await supabase.from('zcl_profiles').select('gd_username').eq('id',this.user.id).maybeSingle();if(error)throw error;this.gdUsername=String(data?.gd_username||'').trim();}if(this.gdUsername)this.eligibleLevels=(list||[]).map(([level])=>level).filter(Boolean).filter(level=>(level.records||[]).some(r=>norm(r.user)===norm(this.gdUsername)&&(Number(r.percent)===100||Number(r.percent)>=Number(level.percentToQualify||100)))).map(level=>({id:String(level.id||level.name),name:level.name}));}catch(e){this.message=e.message||'Could not load opinions.';this.isError=true;}finally{this.loading=false;}},
 async submitOpinion(){const p=Number(this.placement),level=this.eligibleLevels.find(x=>x.id===this.selectedLevelId);if(!Number.isInteger(p)||p<1||!this.opinion.trim()){this.message='Enter a whole-number placement and explain your reasoning.';this.isError=true;return;}if(!level)return;this.busy=true;this.message='';try{const {error}=await supabase.rpc('zcl_submit_level_opinion',{p_level_id:level.id,p_level_name:level.name,p_placement:p,p_opinion:this.opinion.trim()});if(error)throw error;this.message='Your opinion has been submitted.';this.isError=false;this.placement='';this.opinion='';const {data,error:reloadError}=await supabase.from('zcl_level_opinions').select('*').order('created_at',{ascending:false});if(reloadError)throw reloadError;this.opinions=data||[];}catch(e){this.message=e.message||'Could not submit your opinion.';this.isError=true;}finally{this.busy=false;}}
 }};
