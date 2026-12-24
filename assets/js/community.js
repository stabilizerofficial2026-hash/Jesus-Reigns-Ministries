/* JRM Community: member profiles, groups, activities, and text-only faith feed. */
(function () {
  'use strict';
  const cfg = window.JRM_CONFIG;
  if (!cfg || !window.supabase) return;
  const sb = window.JRM_SUPABASE || (window.JRM_SUPABASE = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey));
  const $ = id => document.getElementById(id);
  const escapeHtml = value => String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const blocked = /(https?:\/\/|www\.|[\w.+-]+@[\w.-]+\.[a-z]{2,}|porn|pornograph|onlyfans|escort|sex tape|casino|crypto giveaway|investment guaranteed|loan scam|scam|hate speech|political debate|harass|explicit nude)/i;
  let session = null, profile = null, givingProfile = null, channel = null, activityChannel = null, groupRows = [], memberDirectory = [];
  const status = (id, message, bad) => { const el=$(id); if(el){el.textContent=message;el.className='community-status'+(bad?' is-error':'');} };
  const fmt = value => new Date(value).toLocaleString('en-PH',{timeZone:'Asia/Manila',dateStyle:'medium',timeStyle:'short'});
  const avatarUrl = path => path ? sb.storage.from('jrm-avatars').getPublicUrl(path).data.publicUrl : 'assets/brand/jrm-logo.png';

  async function refreshAuth(s) {
    session=s;
    $('community-signed-out').hidden=!!session;
    $('community-app').hidden=!session;
    if(channel){sb.removeChannel(channel);channel=null;}
    if(activityChannel){sb.removeChannel(activityChannel);activityChannel=null;}
    if(!session) return;
    await loadProfile();
    await Promise.all([loadGroups(),loadPosts(),loadMembers()]);
    subscribeActivityNotices();
  }

  async function loadProfile() {
    const {data,error}=await sb.from('member_profiles').select('*').eq('user_id',session.user.id).maybeSingle();
    if(error){console.error(error);return;}
    profile=data;
    const {data:givingData,error:givingError}=await sb.from('member_profile_giving').select('donated_amount,donation_visibility').eq('user_id',session.user.id).maybeSingle();
    if(givingError)console.error('JRM private giving profile load failed:',givingError);
    givingProfile=givingData||null;
    const meta=session.user.user_metadata||{};
    const basic=$('community-profile-basic-form'), story=$('community-profile-story-form'), giving=$('community-profile-giving-form'), privacy=$('community-profile-privacy-form');
    basic.elements.display_name.value=(data&&data.display_name)||meta.full_name||'';
    basic.elements.outreach.value=data&&data.outreach||'';
    basic.elements.ministry.value=data&&data.ministry||'';
    story.elements.bio.value=data&&data.bio||'';
    story.elements.life_verse.value=data&&data.life_verse||'';
    giving.elements.donated_amount.value=givingProfile&&givingProfile.donated_amount!=null?givingProfile.donated_amount:'';
    giving.elements.donation_visibility.value=givingProfile&&givingProfile.donation_visibility||'private';
    privacy.elements.profile_public.checked=data?data.profile_public!==false:true;
    $('community-stat-privacy').textContent=data&&data.profile_public===false?'Private':'Discoverable';
    $('community-avatar-preview').src=avatarUrl(data&&data.avatar_path);
  }

  async function saveProfileSection(form, fields, statusId, validate) {
    if(!session)return;
    const row={user_id:session.user.id,updated_at:new Date().toISOString()};
    for(const key of fields){
      const control=form.elements[key];
      if(key==='profile_public')row[key]=control.checked;
      else if(key==='donated_amount'){
        const amount=Number(control.value||0);
        if(!Number.isFinite(amount)||amount<0)return status(statusId,'Please enter a valid non-negative amount.',true);
        row[key]=amount;
      } else row[key]=control.value.trim()||null;
    }
    if(validate&&!validate(row))return;
    const button=form.querySelector('button[type="submit"]');
    if(button){button.disabled=true;button.dataset.originalText=button.textContent;button.textContent='Saving…';}
    let result;
    try {
      if(form.id==='community-profile-giving-form'){
        result=givingProfile
          ? await sb.from('member_profile_giving').update({donated_amount:row.donated_amount,donation_visibility:row.donation_visibility,updated_at:row.updated_at}).eq('user_id',session.user.id)
          : await sb.from('member_profile_giving').insert({user_id:session.user.id,donated_amount:row.donated_amount,donation_visibility:row.donation_visibility,updated_at:row.updated_at});
      } else {
        result=profile
          ? await sb.from('member_profiles').update(row).eq('user_id',session.user.id)
          : await sb.from('member_profiles').insert({...row,display_name:session.user.user_metadata?.full_name||'JRM Member'});
      }
    } catch(error) {
      result={error};
    } finally {
      if(button){button.disabled=false;button.textContent=button.dataset.originalText||'Save changes';}
    }
    const error=result&&result.error;
    status(statusId,error?'Could not save changes: '+error.message:'Saved successfully. Your other profile sections were left unchanged.',!!error);
    if(!error){await loadProfile();await loadMembers();await loadPosts();}
  }
  $('community-profile-basic-form').addEventListener('submit',e=>{e.preventDefault();saveProfileSection(e.currentTarget,['display_name','outreach','ministry'],'community-profile-basic-status',row=>{if(!row.display_name)return status('community-profile-basic-status','Please enter your display name.',true);return true;});});
  $('community-profile-story-form').addEventListener('submit',e=>{e.preventDefault();saveProfileSection(e.currentTarget,['bio','life_verse'],'community-profile-story-status');});
  $('community-profile-giving-form').addEventListener('submit',e=>{e.preventDefault();saveProfileSection(e.currentTarget,['donated_amount','donation_visibility'],'community-profile-giving-status');});
  $('community-profile-privacy-form').addEventListener('submit',e=>{e.preventDefault();saveProfileSection(e.currentTarget,['profile_public'],'community-profile-privacy-status');});

  $('community-avatar').addEventListener('change',async e=>{
    const file=e.target.files&&e.target.files[0]; if(!file||!session)return;
    if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>5*1024*1024){status('community-profile-status','Choose a JPG, PNG, or WebP image up to 5 MB.',true);e.target.value='';return;}
    const ext=file.type==='image/png'?'png':file.type==='image/webp'?'webp':'jpg';
    const path=session.user.id+'/avatar.'+ext;
    const {error}=await sb.storage.from('jrm-avatars').upload(path,file,{upsert:true,contentType:file.type,cacheControl:'3600'});
    if(error){status('community-profile-status','Photo upload failed: '+error.message,true);return;}
    const avatarRow={avatar_path:path,updated_at:new Date().toISOString()};
    const avatarResult=profile
      ? await sb.from('member_profiles').update(avatarRow).eq('user_id',session.user.id)
      : await sb.from('member_profiles').insert({user_id:session.user.id,display_name:session.user.user_metadata?.full_name||'Member',...avatarRow});
    const saveError=avatarResult.error;
    if(saveError){status('community-profile-status','Photo uploaded, but profile update failed: '+saveError.message,true);return;}
    status('community-profile-status','Profile photo updated.',false);await loadProfile();
  });

  async function loadMembers() {
    const root=$('community-members');if(!root||!session)return;
    const {data,error}=await sb.from('member_profiles').select('user_id,display_name,outreach,ministry,bio,life_verse,avatar_path,updated_at').eq('profile_public',true).order('updated_at',{ascending:false}).limit(100);
    if(error){root.innerHTML='<p class="community-muted">Member directory could not be loaded.</p>';return;}
    memberDirectory=data||[];renderMembers();
  }
  function renderMembers(){
    const root=$('community-members');if(!root)return;
    const q=($('community-member-search').value||'').trim().toLowerCase();
    const rows=memberDirectory.filter(p=>[p.display_name,p.outreach,p.ministry].join(' ').toLowerCase().includes(q));
    root.innerHTML=rows.map(p=>'<article class="community-member-card"><img src="'+escapeHtml(avatarUrl(p.avatar_path))+'" alt=""><div><strong>'+escapeHtml(p.display_name||'JRM Member')+'</strong><small>'+escapeHtml(p.outreach||'JRM Community')+'</small><small>'+escapeHtml(p.ministry||'')+'</small></div><button type="button" class="btn btn-navy btn-sm" data-view-profile="'+p.user_id+'">View profile</button></article>').join('')||'<p class="community-muted">No public profiles match your search yet.</p>';
  }
  $('community-subnav').addEventListener('click',e=>{
    const button=e.target.closest('[data-community-target]');if(!button)return;
    const target=$(button.dataset.communityTarget);if(target)target.scrollIntoView({behavior:'smooth',block:'start'});
  });
  $('community-member-search').addEventListener('input',renderMembers);
  $('community-members').addEventListener('click',async e=>{
    const b=e.target.closest('[data-view-profile]');if(!b)return;
    const p=memberDirectory.find(x=>x.user_id===b.dataset.viewProfile);
    if(!p)return;
    const {data:full}=await sb.from('member_profiles').select('display_name,outreach,ministry,bio,life_verse,avatar_path').eq('user_id',p.user_id).maybeSingle();
    if(!full)return;
    const {data:giving}=await sb.from('member_profile_giving').select('donated_amount,donation_visibility').eq('user_id',p.user_id).maybeSingle();
    const donation=giving&&giving.donation_visibility==='public'&&Number(giving.donated_amount)>0?'<p><strong>Outreach giving (self-declared):</strong> ₱'+Number(giving.donated_amount).toLocaleString('en-PH')+'</p>':'';
    const box=$('community-profile-view');
    box.innerHTML='<button type="button" class="community-profile-close" aria-label="Close profile">×</button><div class="community-profile-modal"><img src="'+escapeHtml(avatarUrl(full.avatar_path))+'" alt=""><h3>'+escapeHtml(full.display_name||'JRM Member')+'</h3><p><strong>Outreach:</strong> '+escapeHtml(full.outreach||'—')+'</p><p><strong>Ministry:</strong> '+escapeHtml(full.ministry||'—')+'</p><p>'+escapeHtml(full.bio||'')+'</p><p><strong>Life Verse:</strong> '+escapeHtml(full.life_verse||'—')+'</p>'+donation+'</div>';
    box.hidden=false;box.scrollIntoView({behavior:'smooth',block:'center'});
  });

  $('community-group-form').addEventListener('submit',async e=>{
    e.preventDefault();if(!session)return;
    const f=e.currentTarget, name=f.elements.name.value.trim(), type=f.elements.group_type.value, description=f.elements.description.value.trim();
    if(name.length<3)return status('community-group-status','Group name must be at least 3 characters.',true);
    const {data,error}=await sb.from('discipleship_groups').insert({leader_id:session.user.id,name,group_type:type,description}).select('id').single();
    if(error)return status('community-group-status','Could not create group: '+error.message,true);
    const {error:memberError}=await sb.from('discipleship_group_members').insert({group_id:data.id,user_id:session.user.id,status:'approved'});
    if(memberError)status('community-group-status','Group created, but leader membership needs refresh: '+memberError.message,true);
    else status('community-group-status','Your group is live. You are its leader.',false);
    f.reset();await loadGroups();
  });

  async function loadGroups() {
    const root=$('community-groups-list'); if(!root||!session)return;
    const {data:groups,error}=await sb.from('discipleship_groups').select('*').eq('is_open',true).order('created_at',{ascending:false}).limit(80);
    if(error){root.innerHTML='<p class="community-muted">Could not load groups. Please refresh.</p>';return;}
    groupRows=groups||[];
    if(!groupRows.length){root.innerHTML='<p class="community-muted">No groups yet. Create the first prayer or discipleship group.</p>';const activityRoot=$('community-activity-list');if(activityRoot)activityRoot.innerHTML='<p class="community-muted">Join or create a group to see upcoming activities here.</p>';$('community-stat-groups').textContent='0';$('community-stat-activities').textContent='0';return;}
    const ids=groupRows.map(g=>g.id);
    const [membersRes,profilesRes,actsRes]=await Promise.all([
      sb.from('discipleship_group_members').select('id,group_id,user_id,status').in('group_id',ids),
      sb.from('member_profiles').select('user_id,display_name,avatar_path,profile_public').in('user_id',groupRows.map(g=>g.leader_id)),
      sb.from('discipleship_activities').select('*').in('group_id',ids).order('activity_at',{ascending:true}).limit(100)
    ]);
    const members=membersRes.data||[],profiles=profilesRes.data||[],activities=actsRes.data||[];
    $('community-stat-groups').textContent=String(groupRows.filter(g=>g.leader_id===session.user.id||members.some(m=>m.group_id===g.id&&m.user_id===session.user.id&&m.status==='approved')).length);
    const activityRoot=$('community-activity-list');
    if(activityRoot){
      const visibleActivities=activities.filter(a=>new Date(a.activity_at)>=new Date()).sort((a,b)=>new Date(a.activity_at)-new Date(b.activity_at));
      $('community-stat-activities').textContent=String(visibleActivities.length);
      activityRoot.innerHTML=visibleActivities.map(a=>{const group=groupRows.find(g=>g.id===a.group_id);return '<article class="community-activity-hub-card"><span class="community-type">'+escapeHtml(group&&group.group_type||'Group activity')+'</span><strong>'+escapeHtml(a.title)+'</strong><time>'+escapeHtml(fmt(a.activity_at))+'</time><p>'+escapeHtml(group&&group.name||'JRM Group')+' · '+escapeHtml(a.details||'')+'</p></article>';}).join('')||'<p class="community-muted">No upcoming activities in your groups yet. Join a group or check back later.</p>';
    }
    root.innerHTML=groupRows.map(g=>{
      const leader=profiles.find(p=>p.user_id===g.leader_id);
      const own=members.find(m=>m.group_id===g.id&&m.user_id===session.user.id);
      const isLeader=g.leader_id===session.user.id;
      const count=members.filter(m=>m.group_id===g.id&&m.status==='approved').length;
      const countLabel=isLeader?count+' members':own&&own.status==='approved'?'You are a member':'Open group';
      const upcoming=activities.filter(a=>a.group_id===g.id&&new Date(a.activity_at)>=new Date()).slice(0,3);
      const requests=isLeader?members.filter(m=>m.group_id===g.id&&m.status==='requested'):[];
      const activityHtml=upcoming.map(a=>'<div class="community-activity"><strong>'+escapeHtml(a.title)+'</strong><time>'+escapeHtml(fmt(a.activity_at))+'</time><p>'+escapeHtml(a.details||'')+'</p></div>').join('');
      let action='';
      if(isLeader) action='<span class="community-leader-tag">You lead this group</span>';
      else if(!own) action='<button class="btn btn-gold btn-sm" data-join="'+g.id+'">Request to Join</button>';
      else if(own.status==='requested') action='<span class="community-request-tag">Request pending</span><button class="text-button" data-abandon="'+own.id+'">Withdraw request</button>';
      else if(own.status==='approved') action='<span class="community-approved-tag">Member</span>';
      else action='<button class="btn btn-gold btn-sm" data-join="'+g.id+'">Request Again</button>';
      const requestHtml=requests.map(m=>'<div class="community-request"><span>'+escapeHtml(m.user_id.slice(0,8))+'…</span><button class="btn btn-gold btn-sm" data-approve="'+m.id+'">Approve</button><button class="text-button" data-reject="'+m.id+'">Decline</button></div>').join('');
      const leaderTools=isLeader?'<form class="community-activity-form" data-activity-form="'+g.id+'"><input name="title" maxlength="120" required placeholder="Daily devotion / prayer activity"><input name="activity_at" type="datetime-local" required><input name="details" maxlength="1000" placeholder="Details or meeting instructions"><button class="btn btn-navy btn-sm" type="submit">Schedule activity</button></form>'+ (requests.length?'<div class="community-requests"><strong>Membership requests</strong>'+requestHtml+'</div>':''):'';
      return '<article class="community-group-card"><div class="community-group-top"><div><span class="community-type">'+escapeHtml(g.group_type)+'</span><h4>'+escapeHtml(g.name)+'</h4></div><span class="community-member-count">'+count+' members</span></div><p>'+escapeHtml(g.description||'A JRM faith community.')+'</p><p class="community-group-leader">Leader: '+escapeHtml(leader&&leader.display_name||'JRM Member')+'</p><div class="community-group-actions">'+action+'</div>'+ (activityHtml?'<div class="community-activities"><strong>Upcoming group activities</strong>'+activityHtml+'</div>':'')+leaderTools+'</article>';
    }).join('');
  }

  $('community-groups-list').addEventListener('click',async e=>{
    const b=e.target.closest('button');if(!b)return;
    if(b.dataset.join){const {error}=await sb.from('discipleship_group_members').upsert({group_id:b.dataset.join,user_id:session.user.id,status:'requested',requested_at:new Date().toISOString()},{onConflict:'group_id,user_id'});status('community-group-status',error?'Could not request membership: '+error.message:'Your join request was sent to the group leader.',!!error);await loadGroups();}
    if(b.dataset.abandon){const {error}=await sb.from('discipleship_group_members').update({status:'abandoned',updated_at:new Date().toISOString()}).eq('id',b.dataset.abandon);if(error)status('community-group-status',error.message,true);await loadGroups();}
    if(b.dataset.approve||b.dataset.reject){const id=b.dataset.approve||b.dataset.reject;const {error}=await sb.from('discipleship_group_members').update({status:b.dataset.approve?'approved':'abandoned',updated_at:new Date().toISOString()}).eq('id',id);if(error)status('community-group-status','Could not update request: '+error.message,true);await loadGroups();}
  });
  $('community-groups-list').addEventListener('submit',async e=>{
    const f=e.target.closest('[data-activity-form]');if(!f)return;e.preventDefault();
    const title=f.elements.title.value.trim(),at=new Date(f.elements.activity_at.value).toISOString(),details=f.elements.details.value.trim();
    const {error}=await sb.from('discipleship_activities').insert({group_id:f.dataset.activityForm,leader_id:session.user.id,title,activity_at:at,details});
    status('community-group-status',error?'Could not schedule activity: '+error.message:'Group activity scheduled. Approved members will see it here.',!!error);if(!error)await loadGroups();
  });

  function subscribeActivityNotices(){
    if(!session)return;
    channel=sb.channel('jrm-group-requests-'+session.user.id)
      .on('postgres_changes',{event:'*',schema:'public',table:'community_posts',filter:'status=eq.published'},()=>loadPosts())
      .on('postgres_changes',{event:'*',schema:'public',table:'community_posts',filter:'user_id=eq.'+session.user.id},()=>loadPosts())
      .on('postgres_changes',{event:'INSERT',schema:'public',table:'discipleship_group_members'},async payload=>{
        const {data:g}=await sb.from('discipleship_groups').select('name,leader_id').eq('id',payload.new.group_id).maybeSingle();
        if(g&&g.leader_id===session.user.id){if('Notification'in window&&Notification.permission==='granted')new Notification('New JRM group request',{body:'A member requested to join '+g.name+'.'});await loadGroups();}
      }).subscribe();
    activityChannel=sb.channel('jrm-group-activities-'+session.user.id)
      .on('postgres_changes',{event:'INSERT',schema:'public',table:'discipleship_activities'},async payload=>{
        const g=groupRows.find(x=>x.id===payload.new.group_id);if(g&&g.leader_id!==session.user.id){if('Notification'in window&&Notification.permission==='granted')new Notification('New group activity',{body:payload.new.title+' • '+g.name});await loadGroups();}
      }).subscribe();
  }

  $('community-post-form').addEventListener('submit',async e=>{
    e.preventDefault();if(!session)return;
    const f=e.currentTarget,body=f.elements.body.value.trim(),type=f.elements.post_type.value;
    if(body.length<3||body.length>2000)return status('community-post-status','Write between 3 and 2,000 characters.',true);
    if(blocked.test(body))return status('community-post-status','Your submission could not be accepted because it appears to fall outside the JRM Community Guidelines. Please share text-only, Christ-centered content such as Scripture, devotionals, testimonies, or prayer encouragement. External links, advertisements, promotional material, sexual content, scams or fraudulent claims, harassment, and divisive or inflammatory debates are not permitted.',true);
    const {data:authData,error:authError}=await sb.auth.getUser();
    const currentUser=authData&&authData.user;
    if(authError||!currentUser)return status('community-post-status','Your sign-in session is not valid. Please sign out and sign in again before posting.',true);
    if(currentUser.id!==session.user.id)return status('community-post-status','Your account session changed. Please refresh the page and try again.',true);
    const {error}=await sb.from('community_posts').insert({user_id:currentUser.id,post_type:type,body,status:'pending'});
    if(error){console.error('JRM community post submission failed:',error);return status('community-post-status','Post could not be submitted: '+error.message,true);}
    f.reset();status('community-post-status','Your post has been submitted and is visible to you as awaiting ministry review. It will appear publicly after approval.',false);
    await loadPosts();
  });

  async function loadPosts(){
    const root=$('community-posts');if(!root||!session)return;
    const {data:posts,error}=await sb.from('community_posts').select('*').or('status.eq.published,user_id.eq.'+session.user.id).order('created_at',{ascending:false}).limit(80);
    if(error){root.innerHTML='<p class="community-muted">Could not load posts right now. Please refresh and try again.</p>';return;}
    if(!posts||!posts.length){root.innerHTML='<p class="community-muted">No posts to show yet. Your published posts and submissions awaiting review will appear here.</p>';return;}
    $('community-stat-posts').textContent=String(posts.filter(p=>p.user_id===session.user.id).length);
    const userIds=[...new Set(posts.map(p=>p.user_id))];
    const [profilesRes,givingRes]=await Promise.all([
      sb.from('member_profiles').select('user_id,display_name,avatar_path,profile_public').in('user_id',userIds),
      sb.from('member_profile_giving').select('user_id,donated_amount,donation_visibility').in('user_id',userIds)
    ]);
    const map=new Map((profilesRes.data||[]).map(p=>[p.user_id,p]));
    const givingMap=new Map((givingRes.data||[]).map(p=>[p.user_id,p]));
    root.innerHTML=posts.map(p=>{
      const person=map.get(p.user_id)||{},giving=givingMap.get(p.user_id)||{},name=person.display_name||'JRM Member',avatar=avatarUrl(person.avatar_path);
      const donation=giving.donation_visibility==='public'&&Number(giving.donated_amount)>0?'<small class="community-donation">Outreach giving (self-declared): ₱'+Number(giving.donated_amount).toLocaleString('en-PH')+'</small>':'';
      const statusLabel=p.status==='pending'?'Awaiting ministry review':p.status==='removed'?'Not approved':'Published';
      const statusClass=p.status==='pending'?'is-pending':p.status==='removed'?'is-removed':'is-published';
      const own=p.user_id===session.user.id;
      const profileAction=person.user_id?'<button type="button" class="text-button" data-view-profile="'+p.user_id+'">View profile</button>':'';
      return '<article class="community-post-card '+(own?'is-own-post':'')+'"><div class="community-post-author"><img src="'+escapeHtml(avatar)+'" alt=""><div><strong>'+escapeHtml(name)+(own?' <span class="community-you-tag">You</span>':'')+'</strong><small>'+escapeHtml(fmt(p.created_at))+' • '+escapeHtml(p.post_type)+'</small>'+donation+'</div><span class="community-post-status '+statusClass+'">'+statusLabel+'</span>'+profileAction+'</div><p>'+escapeHtml(p.body).replace(/\n/g,'<br>')+'</p></article>';
    }).join('');
  }
  $('community-profile-view').addEventListener('click',e=>{if(e.target===e.currentTarget||e.target.closest('.community-profile-close'))e.currentTarget.hidden=true;});
  $('community-posts').addEventListener('click',async e=>{
    const b=e.target.closest('[data-view-profile]');if(!b)return;
    const {data:p,error}=await sb.from('member_profiles').select('display_name,outreach,ministry,bio,life_verse,avatar_path').eq('user_id',b.dataset.viewProfile).maybeSingle();
    if(error||!p)return;
    const {data:giving}=await sb.from('member_profile_giving').select('donated_amount,donation_visibility').eq('user_id',b.dataset.viewProfile).maybeSingle();
    const donation=giving&&giving.donation_visibility==='public'&&Number(giving.donated_amount)>0?'<p><strong>Outreach giving (self-declared):</strong> ₱'+Number(giving.donated_amount).toLocaleString('en-PH')+'</p>':'';
    const content='<div class="community-profile-modal"><img src="'+escapeHtml(avatarUrl(p.avatar_path))+'" alt=""><h3>'+escapeHtml(p.display_name||'JRM Member')+'</h3><p><strong>Outreach:</strong> '+escapeHtml(p.outreach||'—')+'</p><p><strong>Ministry:</strong> '+escapeHtml(p.ministry||'—')+'</p><p>'+escapeHtml(p.bio||'')+'</p><p><strong>Life Verse:</strong> '+escapeHtml(p.life_verse||'—')+'</p>'+donation+'</div>';
    const box=$('community-profile-view');box.innerHTML='<button type="button" class="community-profile-close" aria-label="Close profile">×</button>'+content;box.hidden=false;box.scrollIntoView({behavior:'smooth',block:'center'});
  });

  sb.auth.getSession().then(({data})=>refreshAuth(data.session||null));
  sb.auth.onAuthStateChange((_event,s)=>{setTimeout(()=>refreshAuth(s||null),0);});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('community-profile-view'))$('community-profile-view').hidden=true;});
  document.addEventListener('click',e=>{if(e.target.closest('[data-auth-open]'))setTimeout(()=>sb.auth.getSession().then(({data})=>{if(data.session)refreshAuth(data.session);}),500);});
})();