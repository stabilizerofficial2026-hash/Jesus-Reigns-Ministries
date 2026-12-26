/* JRM Community: member profiles, groups, activities, and text-only faith feed. */
(function () {
  'use strict';
  const cfg = window.JRM_CONFIG;
  if (!cfg || !window.supabase) return;
  const sb = window.JRM_SUPABASE || (window.JRM_SUPABASE = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey));
  const $ = id => document.getElementById(id);
  const escapeHtml = value => String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const blocked = /(https?:\/\/|www\.|[\w.+-]+@[\w.-]+\.[a-z]{2,}|porn|pornograph|onlyfans|escort|sex tape|casino|crypto giveaway|investment guaranteed|loan scam|scam|hate speech|political debate|harass|explicit nude)/i;
  let session = null, profile = null, channel = null, activityChannel = null, groupRows = [], memberDirectory = [];
  const status = (id, message, bad) => { const el=$(id); if(el){el.textContent=message;el.className='community-status'+(bad?' is-error':'');} };
  const fmt = value => new Date(value).toLocaleString('en-PH',{timeZone:'Asia/Manila',dateStyle:'medium',timeStyle:'short'});
  const avatarUrl = path => path ? sb.storage.from('jrm-avatars').getPublicUrl(path).data.publicUrl : 'assets/brand/jrm-logo.png';
  const feedForm=$('community-post-form'), feedRoot=$('community-posts');
  if(feedForm&&!$('community-post-quota'))feedForm.insertAdjacentHTML('beforeend','<p id="community-post-quota" class="community-post-quota">3 posts per day</p>');
  if(feedRoot&&!$('community-notifications'))feedRoot.insertAdjacentHTML('beforebegin','<section class="community-notification-panel"><div class="community-section-heading"><div><span class="eyebrow">Your updates</span><h4>Notifications <span id="community-notification-count" class="community-notification-count">0</span></h4></div></div><div id="community-notifications" class="community-notification-list"><p class="community-muted">Loading notifications…</p></div></section>');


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
    await Promise.all([loadNotifications(),updatePostQuota()]);
  }

  async function loadProfile() {
    const {data,error}=await sb.from('member_profiles').select('*').eq('user_id',session.user.id).maybeSingle();
    if(error){console.error(error);return;}
    profile=data;
    const meta=session.user.user_metadata||{};
    const form=$('community-profile-edit-form');
    if(form){
      form.elements.display_name.value=(data&&data.display_name)||meta.full_name||'';
      form.elements.outreach.value=data&&data.outreach||'';
      form.elements.ministry.value=data&&data.ministry||'';
      form.elements.bio.value=data&&data.bio||'';
      form.elements.life_verse.value=data&&data.life_verse||'';
      form.elements.profile_public.checked=data?data.profile_public!==false:true;
    }
    $('community-stat-privacy').textContent=data&&data.profile_public===false?'Private':'Discoverable';
    const displayName=(data&&data.display_name)||meta.full_name||'JRM Member';
    const putText=(id,value,fallback)=>{const el=$(id);if(el)el.textContent=value||fallback;};
    putText('community-profile-display-name',displayName,'JRM Member');
    putText('community-profile-display-outreach',data&&data.outreach,'JRM Community Member');
    putText('community-profile-display-outreach-info',data&&data.outreach,'Not added yet');
    putText('community-profile-display-ministry',data&&data.ministry,'Not added yet');
    const composerAvatar=$('community-composer-avatar');if(composerAvatar)composerAvatar.src=avatarUrl(data&&data.avatar_path);
    putText('community-profile-display-verse',data&&data.life_verse,'Not added yet');
    putText('community-profile-display-bio',data&&data.bio,'Share a little about your walk with Christ.');
    $('community-avatar-preview').src=avatarUrl(data&&data.avatar_path);
    const cover=$('community-cover-preview');if(cover){const path=data&&data.cover_path;cover.style.backgroundImage=path?'url('+JSON.stringify(sb.storage.from('jrm-avatars').getPublicUrl(path).data.publicUrl)+')':'';cover.classList.toggle('has-cover',!!path);}
  }

  const profileEditForm=$('community-profile-edit-form');
  const profileEditToggle=$('community-edit-profile-toggle');
  const cancelProfileEdit=$('community-cancel-profile-edit');
  if(profileEditForm&&profileEditToggle)profileEditToggle.addEventListener('click',()=>{profileEditForm.hidden=false;profileEditToggle.hidden=true;profileEditForm.scrollIntoView({behavior:'smooth',block:'start'});});
  if(cancelProfileEdit)cancelProfileEdit.addEventListener('click',()=>{profileEditForm.hidden=true;if(profileEditToggle)profileEditToggle.hidden=false;loadProfile();});

  $('community-profile-edit-form').addEventListener('submit',async e=>{
    e.preventDefault();if(!session)return;
    const form=e.currentTarget,row={user_id:session.user.id,updated_at:new Date().toISOString(),
      display_name:form.elements.display_name.value.trim(),
      outreach:form.elements.outreach.value.trim()||null,
      ministry:form.elements.ministry.value.trim()||null,
      bio:form.elements.bio.value.trim()||null,
      life_verse:form.elements.life_verse.value.trim()||null,
      profile_public:form.elements.profile_public.checked
    };
    if(!row.display_name){status('community-profile-edit-status','Please enter your display name.',true);form.elements.display_name.focus();return;}
    const button=form.querySelector('button[type="submit"]');button.disabled=true;button.textContent='Saving…';
    try{
      const result=profile
        ? await sb.from('member_profiles').update(row).eq('user_id',session.user.id)
        : await sb.from('member_profiles').insert({...row});
      if(result.error)throw result.error;
      status('community-profile-edit-status','Your profile information has been saved.',false);
      await loadProfile();profileEditForm.hidden=true;if(profileEditToggle)profileEditToggle.hidden=false;await Promise.all([loadMembers(),loadPosts()]);
    }catch(error){status('community-profile-edit-status','Could not save profile: '+error.message,true);}
    finally{button.disabled=false;button.textContent='Save changes';}
  });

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

  $('community-cover').addEventListener('change',async e=>{
    const file=e.target.files&&e.target.files[0];if(!file||!session)return;
    if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>5*1024*1024){status('community-profile-status','Choose a JPG, PNG, or WebP cover image up to 5 MB.',true);e.target.value='';return;}
    const ext=file.type==='image/png'?'png':file.type==='image/webp'?'webp':'jpg';
    const path=session.user.id+'/cover.'+ext;
    const {error}=await sb.storage.from('jrm-avatars').upload(path,file,{upsert:true,contentType:file.type,cacheControl:'3600'});
    if(error){status('community-profile-status','Cover upload failed: '+error.message,true);return;}
    const row={cover_path:path,updated_at:new Date().toISOString()};
    const result=profile?await sb.from('member_profiles').update(row).eq('user_id',session.user.id):await sb.from('member_profiles').insert({user_id:session.user.id,display_name:session.user.user_metadata?.full_name||'Member',...row});
    if(result.error){status('community-profile-status','Cover uploaded, but profile update failed: '+result.error.message,true);return;}
    status('community-profile-status','Cover photo updated.',false);await loadProfile();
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
    root.innerHTML=rows.map(p=>'<article class="community-member-card"><img src="'+escapeHtml(avatarUrl(p.avatar_path))+'" alt=""><div><strong>'+escapeHtml(p.display_name||'JRM Member')+'</strong><small>'+escapeHtml(p.outreach||'JRM Community')+'</small><small>'+escapeHtml(p.ministry||'')+'</small></div><button type="button" class="btn btn-navy btn-sm" data-view-profile="'+p.user_id+'">View profile</button>'+groupRows.filter(g=>g.leader_id===session.user.id).map(g=>'<button type="button" class="text-button" data-invite-member="'+p.user_id+'" data-invite-group="'+g.id+'">Invite to '+escapeHtml(g.name)+'</button>').join('')+'</article>').join('')||'<p class="community-muted">No public profiles match your search yet.</p>';
  }
  $('community-profile').addEventListener('click',e=>{
    const action=e.target.closest('[data-profile-action]');if(!action)return;
    const kind=action.dataset.profileAction;
    if(kind==='members')$('community-members-section')?.scrollIntoView({behavior:'smooth',block:'start'});
    if(kind==='posts'){$('community-feed')?.scrollIntoView({behavior:'smooth',block:'start'});$('community-post-body')?.focus({preventScroll:true});}
    if(kind==='discipleship')$('community-groups')?.scrollIntoView({behavior:'smooth',block:'start'});
    if(kind==='edit')$('community-edit-profile-toggle')?.click();
    if(kind==='more'){
      const menu=$('community-profile-more-menu'),open=menu&&menu.hidden;
      if(menu)menu.hidden=!open;action.setAttribute('aria-expanded',String(!!open));
    }
  });
  $('community-post-form').addEventListener('click',e=>{
    const action=e.target.closest('[data-compose-action]');if(!action)return;
    const mode=action.dataset.composeAction;
    $('community-post-form').querySelectorAll('[data-compose-action]').forEach(b=>b.classList.toggle('is-active',b===action));
    const checkin=$('community-checkin-field');if(checkin)checkin.hidden=mode!=='checkin';
    if(mode==='photo')$('community-post-media')?.click();
    if(mode==='checkin')$('community-checkin-location')?.focus();
    if(mode==='status')$('community-post-body')?.focus();
  });
  $('community-subnav').addEventListener('click',e=>{
    const button=e.target.closest('[data-community-target]');if(!button)return;
    $('community-subnav').querySelectorAll('[data-community-target]').forEach(item=>{item.classList.toggle('is-active',item===button);if(item===button)item.setAttribute('aria-current','location');else item.removeAttribute('aria-current');});
    const target=$(button.dataset.communityTarget);if(target)target.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});
  });
  $('community-member-search').addEventListener('input',renderMembers);
  $('community-group-search')?.addEventListener('input',e=>{
    const q=e.target.value.trim().toLowerCase();let visible=0;const root=$('community-groups-list');
    root?.querySelectorAll('[data-group-search]').forEach(card=>{const show=card.dataset.groupSearch.includes(q);card.hidden=!show;if(show)visible++;});
    let empty=$('community-group-search-empty');if(!empty&&root){empty=document.createElement('p');empty.id='community-group-search-empty';empty.className='community-muted';root.append(empty);}
    if(empty){empty.hidden=visible>0||!root?.querySelector('[data-group-search]');empty.textContent='No groups match your search.';}
  });
  $('community-members').addEventListener('click',async e=>{
    const invite=e.target.closest('[data-invite-member]');if(invite){const {error}=await sb.from('discipleship_group_invitations').insert({group_id:invite.dataset.inviteGroup,inviter_id:session.user.id,invitee_id:invite.dataset.inviteMember,status:'invited'});if(error)status('community-group-status','Could not send invitation: '+error.message,true);else{await sb.from('jrm_notifications').insert({user_id:invite.dataset.inviteMember,actor_id:session.user.id,group_id:invite.dataset.inviteGroup,notification_type:'group_invite',title:'You have a group invitation',body:'A group leader invited you to join a JRM group.'});status('community-group-status','Group invitation sent.',false);}return;}
    const b=e.target.closest('[data-view-profile]');if(!b)return;
    await openProfile(b.dataset.viewProfile);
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
    const {data:memberRows,error:membersError}=await sb.from('discipleship_group_members').select('id,group_id,user_id,status').in('group_id',ids);
    if(membersError){root.innerHTML='<p class="community-muted">Group memberships could not be loaded.</p>';return;}
    const members=memberRows||[];
    const [profilesRes,actsRes]=await Promise.all([
      sb.from('member_profiles').select('user_id,display_name,avatar_path,profile_public').in('user_id',[...new Set([...groupRows.map(g=>g.leader_id),...members.map(m=>m.user_id)])]),
      sb.from('discipleship_activities').select('*').in('group_id',ids).order('activity_at',{ascending:true}).limit(100)
    ]);
    const profiles=profilesRes.data||[],activities=actsRes.data||[];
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
      const requestHtml=requests.map(m=>{const requester=profiles.find(p=>p.user_id===m.user_id);return '<div class="community-request"><span>'+escapeHtml(requester&&requester.display_name||'JRM Member')+'</span><button class="btn btn-gold btn-sm" data-approve="'+m.id+'">Approve</button><button class="text-button" data-reject="'+m.id+'">Decline</button></div>';}).join('');
      const leaderTools=isLeader?'<form class="community-assignment-form" data-assignment-form="'+g.id+'"><strong>Send task / Bible Q&amp;A / review to all members</strong><input name="title" maxlength="160" required placeholder="Assignment title"><select name="assignment_type"><option value="task">Task</option><option value="question_answer">Question &amp; Answer</option><option value="essay">Essay</option><option value="bible_reading">Bible reading</option><option value="review">Upcoming review</option></select><textarea name="instructions" rows="3" maxlength="5000" required placeholder="Instructions, questions, or essay prompt"></textarea><input name="due_at" type="datetime-local"><button class="btn btn-gold btn-sm" type="submit">Send to all members</button></form><div class="community-assignment-list" data-assignment-list="'+g.id+'">Loading assignments…</div><form class="community-activity-form" data-activity-form="'+g.id+'"><input name="title" maxlength="120" required placeholder="Daily devotion / prayer activity"><input name="activity_at" type="datetime-local" required><input name="details" maxlength="1000" placeholder="Details or meeting instructions"><button class="btn btn-navy btn-sm" type="submit">Schedule activity</button></form>'+ (requests.length?'<div class="community-requests"><strong>Membership requests</strong>'+requestHtml+'</div>':''):'';
      return '<article class="community-group-card" data-group-search="'+escapeHtml([g.name,g.group_type,g.description,leader&&leader.display_name||''].join(' ').toLowerCase())+'"><div class="community-group-top"><div><span class="community-type">'+escapeHtml(g.group_type)+'</span><h4>'+escapeHtml(g.name)+'</h4></div><span class="community-member-count">'+countLabel+'</span></div><p>'+escapeHtml(g.description||'A JRM faith community.')+'</p><p class="community-group-leader">Leader: '+escapeHtml(leader&&leader.display_name||'JRM Member')+'</p><div class="community-group-actions">'+action+'</div>'+ (activityHtml?'<div class="community-activities"><strong>Upcoming group activities</strong>'+activityHtml+'</div>':'')+leaderTools+'</article>';
    }).join('');
    $('community-group-search')?.dispatchEvent(new Event('input'));
    renderMembers();
    renderTimelineTaskComposer();
    for(const g of groupRows){const node=root.querySelector('[data-assignment-list="'+g.id+'"]');if(node)node.innerHTML=await loadAssignments(g.id);}
  }

  $('community-groups-list').addEventListener('click',async e=>{
    const b=e.target.closest('button');if(!b)return;
    if(b.dataset.join){const {error}=await sb.from('discipleship_group_members').upsert({group_id:b.dataset.join,user_id:session.user.id,status:'requested',requested_at:new Date().toISOString()},{onConflict:'group_id,user_id'});status('community-group-status',error?'Could not request membership: '+error.message:'Your join request was sent to the group leader.',!!error);await loadGroups();}
    if(b.dataset.abandon){const {error}=await sb.from('discipleship_group_members').update({status:'abandoned',updated_at:new Date().toISOString()}).eq('id',b.dataset.abandon);if(error)status('community-group-status',error.message,true);await loadGroups();}
    if(b.dataset.approve||b.dataset.reject){const id=b.dataset.approve||b.dataset.reject;const {error}=await sb.from('discipleship_group_members').update({status:b.dataset.approve?'approved':'abandoned',updated_at:new Date().toISOString()}).eq('id',id);if(error)status('community-group-status','Could not update request: '+error.message,true);await loadGroups();}
  });
  $('community-groups-list').addEventListener('submit',async e=>{
    const task=e.target.closest('[data-assignment-form]');if(task){e.preventDefault();await sendGroupAssignment(task.dataset.assignmentForm,task);return;}
    const f=e.target.closest('[data-activity-form]');if(!f)return;e.preventDefault();
    const title=f.elements.title.value.trim(),at=new Date(f.elements.activity_at.value).toISOString(),details=f.elements.details.value.trim();
    const {error}=await sb.from('discipleship_activities').insert({group_id:f.dataset.activityForm,leader_id:session.user.id,title,activity_at:at,details});
    status('community-group-status',error?'Could not schedule activity: '+error.message:'Group activity scheduled. Approved members will see it here.',!!error);if(!error)await loadGroups();
  });

  function subscribeActivityNotices(){
    if(!session)return;
    channel=sb.channel('jrm-group-requests-'+session.user.id)
      .on('postgres_changes',{event:'*',schema:'public',table:'community_posts',filter:'status=eq.published'},()=>{loadPosts();updatePostQuota();})
      .on('postgres_changes',{event:'*',schema:'public',table:'community_posts',filter:'user_id=eq.'+session.user.id},()=>loadPosts())
      .on('postgres_changes',{event:'INSERT',schema:'public',table:'jrm_notifications',filter:'user_id=eq.'+session.user.id},()=>loadNotifications())
      .on('postgres_changes',{event:'INSERT',schema:'public',table:'discipleship_group_members'},async payload=>{
        const {data:g}=await sb.from('discipleship_groups').select('name,leader_id').eq('id',payload.new.group_id).maybeSingle();
        if(g&&g.leader_id===session.user.id){if('Notification'in window&&Notification.permission==='granted')new Notification('New JRM group request',{body:'A member requested to join '+g.name+'.'});await loadGroups();}
      }).subscribe();
    activityChannel=sb.channel('jrm-group-activities-'+session.user.id)
      .on('postgres_changes',{event:'INSERT',schema:'public',table:'discipleship_activities'},async payload=>{
        const g=groupRows.find(x=>x.id===payload.new.group_id);if(g&&g.leader_id!==session.user.id){if('Notification'in window&&Notification.permission==='granted')new Notification('New group activity',{body:payload.new.title+' • '+g.name});await loadGroups();}
      }).subscribe();
  }


  function manilaDayStart(){
    const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Manila',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
    const v=Object.fromEntries(parts.map(p=>[p.type,p.value]));
    return new Date(v.year+'-'+v.month+'-'+v.day+'T00:00:00+08:00').toISOString();
  }
  async function updatePostQuota(){
    const start=manilaDayStart();
    const {count,error}=await sb.from('community_posts').select('id',{count:'exact',head:true}).eq('user_id',session.user.id).gte('created_at',start);
    const remaining=Math.max(0,3-(count||0));
    const el=$('community-post-quota');if(el)el.textContent=error?'Daily limit: 3 posts':remaining+' of 3 posts remaining today (Philippines time)';
    const submit=$('community-post-form').querySelector('button[type="submit"]');if(submit)submit.disabled=remaining===0;
  }
  $('community-post-media')?.addEventListener('change',e=>{const file=e.target.files&&e.target.files[0],label=$('community-post-media-name');if(label)label.textContent=file?file.name:'No media selected';if(file){const statusButton=$('community-post-form').querySelector('[data-compose-action="photo"]');$('community-post-form').querySelectorAll('[data-compose-action]').forEach(b=>b.classList.toggle('is-active',b===statusButton));}});

  $('community-post-form').addEventListener('submit',async e=>{
    e.preventDefault();if(!session)return;
    const f=e.currentTarget,checkin=$('community-checkin-location'),place=checkin&&checkin.value.trim(),rawBody=f.elements.body.value.trim(),body=(place?'📍 Checked in at '+place+'\n':'')+rawBody,type=f.elements.post_type.value;
    const mediaInput=$('community-post-media'),mediaFile=mediaInput&&mediaInput.files&&mediaInput.files[0];
    if((body.length<3&&!mediaFile)||body.length>2000)return status('community-post-status','Write at least 3 characters or attach a photo/video (maximum 2,000 characters).',true);
    if(blocked.test(body))return status('community-post-status','Please share text-only, Christ-centered content. Links, advertisements, promotions, sexual content, scams, harassment, and divisive debates are not allowed.',true);
    if(mediaFile&&(!/^image\/(jpeg|png|webp)$|^video\/(mp4|webm)$/.test(mediaFile.type)||mediaFile.size>20*1024*1024))return status('community-post-status','Choose a JPG, PNG, WebP, MP4, or WebM file up to 20 MB.',true);
    const {data:authData,error:authError}=await sb.auth.getUser();
    const currentUser=authData&&authData.user;
    if(authError||!currentUser||currentUser.id!==session.user.id)return status('community-post-status','Your sign-in session is not valid. Please refresh and sign in again.',true);
    const publishButton=f.querySelector('button[type="submit"]');publishButton.disabled=true;publishButton.textContent='Publishing…';
    try{
      let media_path=null,media_type=null;
      if(mediaFile){
        const safeName=mediaFile.name.replace(/[^a-zA-Z0-9._-]/g,'_').slice(-90);
        media_path=currentUser.id+'/'+Date.now()+'-'+safeName;media_type=mediaFile.type;
        const upload=await sb.storage.from('jrm-community-media').upload(media_path,mediaFile,{contentType:mediaFile.type,cacheControl:'3600',upsert:false});
        if(upload.error)throw upload.error;
      }
      const visibility=f.elements.visibility.value==='private'?'private':'public';
      const {error}=await sb.from('community_posts').insert({user_id:currentUser.id,post_type:type,body,status:'published',visibility,media_path,media_type});
      if(error)throw error;
      f.reset();const mediaName=$('community-post-media-name');if(mediaName)mediaName.textContent='';const checkinField=$('community-checkin-field');if(checkinField)checkinField.hidden=true;$('community-post-form').querySelectorAll('[data-compose-action]').forEach((b,i)=>b.classList.toggle('is-active',i===0));
      status('community-post-status',visibility==='private'?'Your private post is saved. Only you can see it.':'Your public post is now visible to JRM members.',false);
      await Promise.all([loadPosts(),updatePostQuota()]);
    }catch(error){console.error('JRM post publish failed:',error);status('community-post-status','Post could not be published: '+error.message,true);}
    finally{publishButton.disabled=false;publishButton.textContent='Publish Post';}
  });

  async function loadNotifications(){
    const root=$('community-notifications');if(!root||!session)return;
    const [{data,error},{data:invites}]=await Promise.all([
      sb.from('jrm_notifications').select('*').eq('user_id',session.user.id).order('created_at',{ascending:false}).limit(30),
      sb.from('discipleship_group_invitations').select('id,group_id,inviter_id,created_at').eq('invitee_id',session.user.id).eq('status','invited').order('created_at',{ascending:false})
    ]);
    if(error){root.innerHTML='<p class="community-muted">Notifications are temporarily unavailable.</p>';return;}
    const unread=(data||[]).filter(n=>!n.is_read).length;
    const badge=$('community-notification-count');if(badge)badge.textContent=String(unread);
    const noticeHtml=(data||[]).map(n=>'<article class="community-notice '+(!n.is_read?'is-unread':'')+'"><div><strong>'+escapeHtml(n.title)+'</strong><p>'+escapeHtml(n.body||'')+'</p><small>'+escapeHtml(fmt(n.created_at))+'</small></div>'+(!n.is_read?'<button type="button" class="text-button" data-notice-read="'+n.id+'">Mark read</button>':'')+'</article>').join('');
    const inviteHtml=(invites||[]).map(i=>'<article class="community-notice is-unread"><div><strong>Group invitation</strong><p>You have been invited to join a JRM group.</p><small>'+escapeHtml(fmt(i.created_at))+'</small></div><button type="button" class="btn btn-gold btn-sm" data-accept-invite="'+i.id+'" data-invite-group="'+i.group_id+'">Accept invitation</button></article>').join('');
    root.innerHTML=inviteHtml+noticeHtml||'<p class="community-muted">You are all caught up.</p>';
  }
  $('community-notifications')?.addEventListener('click',async e=>{
    const accept=e.target.closest('[data-accept-invite]');if(accept){
      const groupId=accept.dataset.inviteGroup;
      const {error:memberError}=await sb.from('discipleship_group_members').upsert({group_id:groupId,user_id:session.user.id,status:'approved',requested_at:new Date().toISOString()},{onConflict:'group_id,user_id'});
      if(memberError){status('community-group-status','Could not accept invitation: '+memberError.message,true);return;}
      const {error:inviteError}=await sb.from('discipleship_group_invitations').update({status:'accepted'}).eq('id',accept.dataset.acceptInvite);
      if(inviteError)status('community-group-status','You joined the group, but invitation status could not update.',true);
      else status('community-group-status','Invitation accepted. You are now an approved member of the group.',false);
      await Promise.all([loadNotifications(),loadGroups()]);return;
    }
    const b=e.target.closest('[data-notice-read]');if(!b)return;
    const {error}=await sb.from('jrm_notifications').update({is_read:true}).eq('id',b.dataset.noticeRead);
    if(error)status('community-post-status','Could not update notification: '+error.message,true);else await loadNotifications();
  });

  async function loadPosts(){
    const root=$('community-posts');if(!root||!session)return;
    const {data:posts,error}=await sb.from('community_posts').select('*').eq('status','published').or('visibility.eq.public,user_id.eq.'+session.user.id).order('created_at',{ascending:false}).limit(80);
    if(error){root.innerHTML='<p class="community-muted">Could not load posts right now. Please refresh and try again.</p>';return;}
    if(!posts||!posts.length){root.innerHTML='<p class="community-muted">No posts yet. Be the first to share a Scripture, testimony, or encouragement.</p>';$('community-stat-posts').textContent='0';return;}
    await Promise.all(posts.map(async p=>{if(p.media_path){const {data}=await sb.storage.from('jrm-community-media').createSignedUrl(p.media_path,3600);p.media_url=data?.signedUrl||'';}}));
    posts.sort((a,b)=>{const ap=a.pinned_at?1:0,bp=b.pinned_at?1:0;return bp-ap||new Date(b.created_at)-new Date(a.created_at);});
    $('community-stat-posts').textContent=String(posts.filter(p=>p.user_id===session.user.id).length);
    const userIds=[...new Set(posts.map(p=>p.user_id))],postIds=posts.map(p=>p.id);
    const [profilesRes,likesRes,myLikesRes]=await Promise.all([
      sb.from('member_profiles').select('user_id,display_name,avatar_path,profile_public').in('user_id',userIds),
      sb.from('community_post_likes').select('post_id,user_id').in('post_id',postIds),
      sb.from('community_post_likes').select('post_id').eq('user_id',session.user.id).in('post_id',postIds)
    ]);
    const map=new Map((profilesRes.data||[]).map(p=>[p.user_id,p]));
    const myLikes=new Set((myLikesRes.data||[]).map(x=>x.post_id));
    const likeCounts=new Map();(likesRes.data||[]).forEach(x=>likeCounts.set(x.post_id,(likeCounts.get(x.post_id)||0)+1));
    root.innerHTML=posts.map(p=>{
      const person=map.get(p.user_id)||{},name=person.display_name||'JRM Member',avatar=avatarUrl(person.avatar_path);
      const own=p.user_id===session.user.id,profileAction=person.user_id?'<button type="button" class="text-button" data-view-profile="'+p.user_id+'">View profile</button>':'';
      const edit=own?'<button type="button" class="text-button" data-toggle-visibility="'+p.id+'" data-visibility="'+(p.visibility||'public')+'">'+(p.visibility==='private'?'Make Public':'Make Private')+'</button><button type="button" class="text-button" data-pin-post="'+p.id+'">'+(p.pinned_at?'Unpin':'Pin to profile')+'</button><button type="button" class="text-button" data-edit-post="'+p.id+'">Edit</button><button type="button" class="text-button danger" data-delete-post="'+p.id+'">Delete</button>':'';
      const media=p.media_url?(String(p.media_type||'').includes('video')?'<video class="community-post-media" controls playsinline preload="metadata" src="'+escapeHtml(p.media_url)+'"></video>':'<img class="community-post-media" loading="lazy" src="'+escapeHtml(p.media_url)+'" alt="Photo shared by '+escapeHtml(name)+'">'):'';
      return '<article class="community-post-card '+(own?'is-own-post':'')+(p.pinned_at?' is-pinned-post':'')+'" data-post-id="'+p.id+'">'+(p.pinned_at?'<div class="community-pinned-label"><i class="fa-solid fa-thumbtack"></i> Pinned post</div>':'')+'<div class="community-post-author"><img src="'+escapeHtml(avatar)+'" alt=""><div><strong>'+escapeHtml(name)+(own?' <span class="community-you-tag">You</span>':'')+'</strong><small>'+escapeHtml(fmt(p.created_at))+' • '+escapeHtml(p.post_type)+(p.edited_at?' • Edited':'')+'</small></div>'+profileAction+edit+'</div><p class="community-post-body">'+escapeHtml(p.body).replace(/\n/g,'<br>')+'</p>'+media+'<div class="community-post-actions"><button type="button" data-like-post="'+p.id+'" class="'+(myLikes.has(p.id)?'is-liked':'')+'">♥ <span>'+(likeCounts.get(p.id)||0)+'</span> Like</button><button type="button" data-share-post="'+p.id+'">↗ Share</button></div></article>';
    }).join('');
  }
  $('community-posts').addEventListener('click',async e=>{
    const b=e.target.closest('button');if(!b)return;
    if(b.dataset.toggleVisibility){
      const next=b.dataset.visibility==='private'?'public':'private';b.disabled=true;
      const {error}=await sb.from('community_posts').update({visibility:next}).eq('id',b.dataset.toggleVisibility).eq('user_id',session.user.id);
      if(error){status('community-post-status','Could not change post audience: '+error.message,true);b.disabled=false;}
      else{status('community-post-status',next==='private'?'Post is now private. Only you can see it.':'Post is now public to JRM members.',false);await loadPosts();}return;
    }
    if(b.dataset.pinPost){
      const card=b.closest('[data-post-id]'),currentlyPinned=card?.classList.contains('is-pinned-post');
      const {error}=await sb.from('community_posts').update({pinned_at:currentlyPinned?null:new Date().toISOString()}).eq('id',b.dataset.pinPost).eq('user_id',session.user.id);
      if(error)status('community-post-status','Could not update pinned post: '+error.message,true);else{status('community-post-status',currentlyPinned?'Post unpinned.':'Post pinned to the top of your profile feed.',false);await loadPosts();}
      return;
    }
    if(b.dataset.likePost){
      const postId=b.dataset.likePost,liked=b.classList.contains('is-liked');
      const result=liked?await sb.from('community_post_likes').delete().eq('post_id',postId).eq('user_id',session.user.id):await sb.from('community_post_likes').insert({post_id:postId,user_id:session.user.id});
      if(result.error)status('community-post-status','Could not update Like: '+result.error.message,true);else await loadPosts();
      return;
    }
    if(b.dataset.sharePost){
      const url=location.origin+location.pathname+'#community';
      const card=b.closest('[data-post-id]'),text=(card?.querySelector('.community-post-body')?.innerText||'JRM Community post')+' — '+url;
      try{if(navigator.share)await navigator.share({title:'JRM Community',text,url});else{await navigator.clipboard.writeText(text);status('community-post-status','Post link copied. You can share it with others.',false);}}catch(err){if(err.name!=='AbortError')status('community-post-status','Sharing was not available on this device.',true);}
      return;
    }
    if(b.dataset.editPost){
      const card=b.closest('[data-post-id]'),old=card?.querySelector('.community-post-body')?.innerText||'',next=prompt('Edit your post (text only):',old);
      if(next===null)return;
      const body=next.trim();if(body.length<3||body.length>2000)return status('community-post-status','Post must contain 3–2,000 characters.',true);
      if(blocked.test(body))return status('community-post-status','This text does not meet the JRM Community Guidelines.',true);
      const {error}=await sb.from('community_posts').update({body,edited_at:new Date().toISOString()}).eq('id',b.dataset.editPost).eq('user_id',session.user.id);
      if(error)status('community-post-status','Could not edit post: '+error.message,true);else{status('community-post-status','Post updated.',false);await loadPosts();}
      return;
    }
    if(b.dataset.deletePost){
      if(!confirm('Delete this post permanently?'))return;
      const {error}=await sb.from('community_posts').update({status:'removed'}).eq('id',b.dataset.deletePost).eq('user_id',session.user.id);
      if(error)status('community-post-status','Could not delete post: '+error.message,true);else{status('community-post-status','Post deleted.',false);await loadPosts();await updatePostQuota();}
      return;
    }
  });

  function renderTimelineTaskComposer(){
    const feed=$('community-feed');if(!feed||!session)return;
    let panel=$('community-timeline-task-panel');
    const ledGroups=groupRows.filter(g=>g.leader_id===session.user.id);
    if(!ledGroups.length){if(panel)panel.remove();return;}
    if(!panel){panel=document.createElement('section');panel.id='community-timeline-task-panel';panel.className='community-panel community-timeline-task-panel';const heading=document.createElement('div');heading.className='community-section-heading';heading.innerHTML='<div><span class="eyebrow">Leader tools</span><h3>Send a Group Assignment</h3><p>Publish a task, Bible Q&A, essay, or review to every approved member.</p></div>';panel.appendChild(heading);const form=document.createElement('form');form.className='community-assignment-form';form.id='community-timeline-assignment-form';form.innerHTML='<label>Group<select name="group_id" required></select></label><label>Assignment title<input name="title" maxlength="160" required placeholder="Assignment title"></label><label>Type<select name="assignment_type"><option value="task">Task</option><option value="question_answer">Question &amp; Answer</option><option value="essay">Essay</option><option value="bible_reading">Bible reading</option><option value="review">Upcoming review</option></select></label><label>Instructions / questions<textarea name="instructions" rows="3" maxlength="5000" required placeholder="Write the task or question for all approved members"></textarea></label><label>Due date (optional)<input name="due_at" type="datetime-local"></label><button class="btn btn-gold btn-sm" type="submit">Send to all group members</button>';panel.appendChild(form);feed.insertBefore(panel,feed.querySelector('.community-notification-panel')||feed.firstChild);}
    const select=panel.querySelector('select[name="group_id"]'),current=select.value;
    select.innerHTML=ledGroups.map(g=>'<option value="'+g.id+'">'+escapeHtml(g.name)+'</option>').join('');
    if(ledGroups.some(g=>g.id===current))select.value=current;
  }
  $('community-feed').addEventListener('submit',async e=>{
    const form=e.target.closest('#community-timeline-assignment-form');if(!form)return;e.preventDefault();
    await sendGroupAssignment(form.elements.group_id.value,form);
  });
  async function sendGroupAssignment(groupId,form){
    const title=form.elements.title.value.trim(),instructions=form.elements.instructions.value.trim(),kind=form.elements.assignment_type.value,due=form.elements.due_at.value?new Date(form.elements.due_at.value).toISOString():null;
    const {data:assignment,error}=await sb.from('discipleship_assignments').insert({group_id:groupId,leader_id:session.user.id,title,instructions,assignment_type:kind,due_at:due}).select('id').single();
    if(error)return status('community-group-status','Could not send assignment: '+error.message,true);
    const {data:members}=await sb.from('discipleship_group_members').select('user_id').eq('group_id',groupId).eq('status','approved').neq('user_id',session.user.id);
    if(members?.length){
      const rows=members.map(m=>({user_id:m.user_id,actor_id:session.user.id,group_id:groupId,assignment_id:assignment.id,notification_type:'assignment',title:'New group assignment',body:title+' — '+kind.replace('_',' ')}));
      const {error:noticeError}=await sb.from('jrm_notifications').insert(rows);
      if(noticeError)console.error('Assignment notifications:',noticeError);
    }
    status('community-group-status','Assignment sent to '+(members?.length||0)+' approved member(s).',false);form.reset();await loadGroups();
  }
  async function loadAssignments(groupId){
    const {data:items,error}=await sb.from('discipleship_assignments').select('*').eq('group_id',groupId).order('created_at',{ascending:false}).limit(20);
    if(error)return '';
    const cards=[];
    for(const item of items||[]){
      const {data:myAnswer}=await sb.from('discipleship_assignment_submissions').select('id,answer,submitted_at').eq('assignment_id',item.id).eq('user_id',session.user.id).maybeSingle();
      const answerForm='<form class="community-answer-form" data-answer-assignment="'+item.id+'"><label>Your answer / essay<textarea name="answer" rows="4" maxlength="12000" required placeholder="Write your response…">'+escapeHtml(myAnswer?.answer||'')+'</textarea></label><button class="btn btn-gold btn-sm" type="submit">'+(myAnswer?'Update response':'Submit response')+'</button></form>';
      const leader=groupRows.find(g=>g.id===groupId)?.leader_id===session.user.id;
      let review='';
      if(leader){
        const {data:answers}=await sb.from('discipleship_assignment_submissions').select('user_id,answer,submitted_at').eq('assignment_id',item.id).order('submitted_at',{ascending: false});
        const answerIds=[...new Set((answers||[]).map(x=>x.user_id))];
        const {data:answerProfiles}=answerIds.length?await sb.from('member_profiles').select('user_id,display_name').in('user_id',answerIds):{data:[]};
        const answerNames=new Map((answerProfiles||[]).map(p=>[p.user_id,p.display_name]));
        review='<div class="community-assignment-review"><strong>Member responses ('+(answers||[]).length+')</strong>'+((answers||[]).map(x=>'<p><small>'+escapeHtml(answerNames.get(x.user_id)||'JRM Member')+' • '+escapeHtml(fmt(x.submitted_at))+'</small><br>'+escapeHtml(x.answer)+'</p>').join('')||'<p class="community-muted">No responses submitted yet.</p>')+'</div>';
      }
      cards.push('<article class="community-assignment"><span class="community-type">'+escapeHtml(item.assignment_type)+'</span><strong>'+escapeHtml(item.title)+'</strong><p>'+escapeHtml(item.instructions)+'</p>'+(item.due_at?'<small>Due: '+escapeHtml(fmt(item.due_at))+'</small>':'')+(leader?review:answerForm)+'</article>');
    }
    return cards.join('')||'<p class="community-muted">No assignments yet.</p>';
  }
  $('community-groups-list').addEventListener('submit',async e=>{
    const form=e.target.closest('[data-answer-assignment]');if(!form)return;e.preventDefault();
    const answer=form.elements.answer.value.trim();if(!answer)return;
    const {error}=await sb.from('discipleship_assignment_submissions').upsert({assignment_id:form.dataset.answerAssignment,user_id:session.user.id,answer,submitted_at:new Date().toISOString()},{onConflict:'assignment_id,user_id'});
    status('community-group-status',error?'Could not submit answer: '+error.message:'Your answer has been submitted to your group leader.',!!error);
  });

  $('community-notifications')?.addEventListener('click',async e=>{
    const b=e.target.closest('[data-assignment-open]');if(!b)return;
    const target=$('community-groups');if(target)target.scrollIntoView({behavior:'smooth'});
  });
  $('community-posts').addEventListener('click',async e=>{
    const b=e.target.closest('[data-view-profile]');if(!b)return;
    await openProfile(b.dataset.viewProfile);
  });


  async function openProfile(userId){
    const box=$('community-profile-view');if(!box||!session)return;
    const {data:p,error}=await sb.from('member_profiles').select('user_id,display_name,outreach,ministry,bio,life_verse,avatar_path,cover_path').eq('user_id',userId).maybeSingle();
    if(error||!p){status('community-group-status','This profile could not be opened.',true);return;}
    const [postsRes,groupsRes,mineRes,followersRes,followingRes,myFollowRes]=await Promise.all([
      sb.from('community_posts').select('id,body,post_type,created_at,visibility,media_path,media_type').eq('user_id',userId).eq('status','published').order('created_at',{ascending:false}).limit(30),
      sb.from('discipleship_groups').select('id,name,group_type,description').eq('leader_id',userId).eq('is_open',true).order('created_at',{ascending:false}),
      sb.from('discipleship_group_members').select('group_id,status').eq('user_id',session.user.id),
      sb.from('community_follows').select('follower_id',{count:'exact',head:true}).eq('followed_user_id',userId),
      sb.from('community_follows').select('followed_user_id',{count:'exact',head:true}).eq('follower_id',userId),
      sb.from('community_follows').select('followed_user_id').eq('follower_id',session.user.id).eq('followed_user_id',userId).maybeSingle()
    ]);
    const posts=postsRes.data||[], groups=groupsRes.data||[], mine=mineRes.data||[], isMe=userId===session.user.id, followerCount=Number(followersRes.count||0), followingCount=Number(followingRes.count||0), isFollowing=!!myFollowRes.data;
    const groupHtml=groups.map(g=>{
      const m=mine.find(x=>x.group_id===g.id);
      let action;
      if(isMe)action='<span class="community-leader-tag">You lead this group</span>';
      else if(!m)action='<button type="button" class="btn btn-gold btn-sm" data-profile-join="'+g.id+'">Join Group</button>';
      else if(m.status==='approved')action='<span class="community-approved-tag">Member</span>';
      else if(m.status==='requested')action='<span class="community-request-tag">Request pending</span>';
      else action='<button type="button" class="btn btn-gold btn-sm" data-profile-join="'+g.id+'">Request again</button>';
      return '<article class="community-profile-group"><div><strong>'+escapeHtml(g.name)+'</strong><small>'+escapeHtml(g.group_type)+'</small><p>'+escapeHtml(g.description||'')+'</p></div>'+action+'</article>';
    }).join('')||'<p class="community-muted">This member does not lead any groups yet.</p>';
    await Promise.all(posts.map(async x=>{if(x.media_path){const {data}=await sb.storage.from('jrm-community-media').createSignedUrl(x.media_path,3600);x.media_url=data?.signedUrl||'';}}));
    const postsHtml=posts.map(x=>'<article class="community-profile-post"><small>'+escapeHtml(fmt(x.created_at))+' • '+escapeHtml(x.post_type)+' • '+(x.visibility==='private'?'🔒 Private':'🌐 Public')+'</small><p>'+escapeHtml(x.body).replace(/\\n/g,'<br>')+'</p>'+(x.media_url?(String(x.media_type||'').includes('video')?'<video class="community-post-media" controls playsinline src="'+escapeHtml(x.media_url)+'"></video>':'<img class="community-post-media" loading="lazy" src="'+escapeHtml(x.media_url)+'" alt="Member post">'):'')+'</article>').join('')||'<p class="community-muted">No posts yet.</p>';
    box.innerHTML='<button type="button" class="community-profile-close" aria-label="Close profile">×</button>'+
      '<div class="community-profile-modal" data-profile-user="'+p.user_id+'"><div class="community-profile-cover" style="background-image:'+(p.cover_path?'url('+JSON.stringify(sb.storage.from('jrm-avatars').getPublicUrl(p.cover_path).data.publicUrl)+')':'none')+'"><span>JRM COMMUNITY</span></div><div class="community-profile-head"><img src="'+escapeHtml(avatarUrl(p.avatar_path))+'" alt=""><div class="community-profile-identity"><h3>'+escapeHtml(p.display_name||'JRM Member')+'</h3><small>'+escapeHtml(p.outreach||'JRM Community')+'</small><div class="community-profile-social-stats"><span><strong>'+followerCount+'</strong> Followers</span><span><strong>'+followingCount+'</strong> Following</span><span><strong>'+posts.length+'</strong> Posts</span></div></div></div>'+
      (isMe?'':'<div class="community-profile-actionbar"><button type="button" data-profile-follow data-following="'+String(isFollowing)+'"><i class="fa-solid fa-user-group"></i><span>'+(isFollowing?'Friends':'Follow')+'</span></button><button type="button" disabled title="Direct messages are not available yet"><i class="fa-solid fa-message"></i><span>Message</span></button><button type="button" disabled title="No public phone number is available"><i class="fa-solid fa-phone"></i><span>Call</span></button><button type="button" data-profile-more><i class="fa-solid fa-ellipsis"></i><span>More</span></button></div><div class="community-profile-more-menu" data-profile-more-menu hidden><button type="button" data-profile-tab="groups">View discipleship groups</button><button type="button" data-profile-tab="posts">View posts</button></div>')+
      '<nav class="community-profile-tabs" aria-label="Profile sections">'+
        '<button type="button" aria-selected="true" data-profile-tab="info">Info</button>'+
        '<button type="button" aria-selected="false" data-profile-tab="posts">Posts ('+posts.length+')</button>'+
        '<button type="button" aria-selected="false" data-profile-tab="groups">Groups ('+groups.length+')</button></nav>'+
      '<section data-profile-panel="info" class="community-profile-info-list"><p><i class="fa-solid fa-church"></i><span><small>Church / Outreach</small><strong>'+escapeHtml(p.outreach||'—')+'</strong></span></p><p><i class="fa-solid fa-people-group"></i><span><small>Ministry / Serving Team</small><strong>'+escapeHtml(p.ministry||'—')+'</strong></span></p><p><i class="fa-solid fa-heart"></i><span><small>About</small><strong>'+escapeHtml(p.bio||'—')+'</strong></span></p><p><i class="fa-solid fa-book-bible"></i><span><small>Life Verse</small><strong>'+escapeHtml(p.life_verse||'—')+'</strong></span></p></section>'+
      '<section data-profile-panel="posts" hidden>'+postsHtml+'</section>'+
      '<section data-profile-panel="groups" hidden>'+groupHtml+'</section></div>';
    box.hidden=false;box.scrollIntoView({behavior:'smooth',block:'center'});
  }

  $('community-profile-view').addEventListener('click',async e=>{
    const box=e.currentTarget;
    if(e.target===box||e.target.closest('.community-profile-close')){box.hidden=true;return;}
    const tab=e.target.closest('[data-profile-tab]');
    if(tab){
      box.querySelectorAll('[data-profile-tab]').forEach(b=>b.setAttribute('aria-selected',String(b===tab)));
      box.querySelectorAll('[data-profile-panel]').forEach(sec=>{sec.hidden=sec.dataset.profilePanel!==tab.dataset.profileTab;});
      return;
    }
    const follow=e.target.closest('[data-profile-follow]');
    if(follow){
      const userId=box.querySelector('[data-profile-user]')?.dataset.profileUser;if(!userId)return;
      follow.disabled=true;const wasFollowing=follow.dataset.following==='true';
      const result=wasFollowing?await sb.from('community_follows').delete().eq('follower_id',session.user.id).eq('followed_user_id',userId):await sb.from('community_follows').insert({follower_id:session.user.id,followed_user_id:userId});
      if(result.error){status('community-group-status','Could not update follow: '+result.error.message,true);follow.disabled=false;}
      else await openProfile(userId);
      return;
    }
    if(e.target.closest('[data-profile-more]')){const menu=box.querySelector('[data-profile-more-menu]');if(menu)menu.hidden=!menu.hidden;return;}
    const join=e.target.closest('[data-profile-join]');
    if(join&&session){
      join.disabled=true;
      const {error}=await sb.from('discipleship_group_members').upsert({group_id:join.dataset.profileJoin,user_id:session.user.id,status:'requested',requested_at:new Date().toISOString()},{onConflict:'group_id,user_id'});
      status('community-group-status',error?'Could not request membership: '+error.message:'Your join request was sent to the group leader.',!!error);
      if(error)join.disabled=false;else join.textContent='Request pending';
      await loadGroups();
    }
  });

  sb.auth.getSession().then(({data})=>refreshAuth(data.session||null));
  sb.auth.onAuthStateChange((_event,s)=>{setTimeout(()=>refreshAuth(s||null),0);});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('community-profile-view'))$('community-profile-view').hidden=true;});
  document.addEventListener('click',e=>{if(e.target.closest('[data-auth-open]'))setTimeout(()=>sb.auth.getSession().then(({data})=>{if(data.session)refreshAuth(data.session);}),500);});
})();
/* Unified members + groups search bar (drives the existing member and group filters). */
(function () {
  const form = document.getElementById('jrm-people-search');
  if (!form) return;
  const input = document.getElementById('jrm-people-search-input');
  const clearBtn = document.getElementById('jrm-people-clear');
  const summary = document.getElementById('jrm-people-summary');
  const memberSearch = document.getElementById('community-member-search');
  const groupSearch = document.getElementById('community-group-search');

  function applyQuery(q) {
    if (memberSearch) { memberSearch.value = q; memberSearch.dispatchEvent(new Event('input')); }
    if (groupSearch) { groupSearch.value = q; groupSearch.dispatchEvent(new Event('input')); }
    clearBtn.hidden = !q;
    window.setTimeout(function () {
      const members = document.querySelectorAll('#community-members .community-member-card').length;
      const groups = Array.prototype.filter.call(
        document.querySelectorAll('#community-groups [data-group-search]'),
        function (c) { return !c.hidden; }
      ).length;
      summary.textContent = q
        ? members + ' member' + (members === 1 ? '' : 's') + ' and ' + groups + ' group' + (groups === 1 ? '' : 's') + ' match “' + q + '”'
        : '';
    }, 350);
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    const q = input.value.trim();
    applyQuery(q);
    const target = document.getElementById(q ? 'community-members-section' : 'community-feed');
    if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  input.addEventListener('input', function () {
    clearBtn.hidden = !input.value;
    if (!input.value) applyQuery('');
  });

  clearBtn.addEventListener('click', function () {
    input.value = '';
    applyQuery('');
    input.focus();
  });
})();
