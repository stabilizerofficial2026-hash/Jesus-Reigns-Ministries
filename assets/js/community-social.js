/* JRM Community Social: media timeline, follows, comments and discipleship check-ins. */
(function () {
  'use strict';
  const cfg = window.JRM_CONFIG;
  if (!cfg || !window.supabase) return;
  const sb = window.JRM_SUPABASE || (window.JRM_SUPABASE = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey));
  const $ = id => document.getElementById(id);
  const escapeHtml = value => String(value == null ? '' : value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt = value => new Date(value).toLocaleString('en-PH',{timeZone:'Asia/Manila',dateStyle:'medium',timeStyle:'short'});
  const blocked = /(https?:\/\/|www\.|[\w.+-]+@[\w.-]+\.[a-z]{2,}|porn|pornograph|onlyfans|escort|sex tape|casino|crypto giveaway|investment guaranteed|loan scam|scam|hate speech|political debate|harass|explicit nude)/i;
  const BUCKET = 'jrm-community-media';
  let session = null, channel = null, currentFilter = 'all', following = new Set(), loading = false;
  const say = (message, bad) => { const el=$('community-post-status'); if(el){el.textContent=message;el.className='community-status'+(bad?' is-error':'');} };
  const manilaDate = () => new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Manila',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());

  function setupComposer() {
    const form=$('community-post-form');
    if(!form || $('community-post-media')) return;
    const controls=document.createElement('div');
    controls.className='jrm-social-composer-tools';
    controls.innerHTML='<label class="jrm-media-picker"><i class="fa-regular fa-image"></i> Add photo / video<input id="community-post-media" type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"></label><span class="jrm-media-help">One photo or video · up to 20 MB</span><div id="community-media-preview" class="jrm-media-preview" hidden></div>';
    const footer=form.querySelector('.community-post-footer');
    if(footer) form.insertBefore(controls,footer); else form.appendChild(controls);
    const file=$('community-post-media');
    file.addEventListener('change',()=>{
      const f=file.files&&file.files[0],preview=$('community-media-preview');
      if(!f){preview.hidden=true;preview.innerHTML='';return;}
      const valid=/^(image\/(jpeg|png|webp)|video\/(mp4|webm))$/.test(f.type);
      if(!valid || f.size>20*1024*1024){file.value='';preview.hidden=true;preview.innerHTML='';say('Choose a JPG, PNG, WebP, MP4 or WebM file up to 20 MB.',true);return;}
      const url=URL.createObjectURL(f);
      preview.innerHTML=(f.type.startsWith('image/')?'<img src="'+url+'" alt="Selected post preview">':'<video src="'+url+'" controls playsinline></video>')+'<button type="button" class="jrm-media-remove" aria-label="Remove attachment">Remove</button>';
      preview.hidden=false;
      preview.querySelector('.jrm-media-remove').addEventListener('click',()=>{URL.revokeObjectURL(url);file.value='';preview.hidden=true;preview.innerHTML='';});
    });
    form.addEventListener('submit',async e=>{
      e.preventDefault();e.stopImmediatePropagation();
      if(!session)return;
      const body=form.elements.body.value.trim(),fileNow=file.files&&file.files[0],type=form.elements.post_type.value;
      if(!fileNow && (body.length<3||body.length>2000))return say('Write at least 3 characters, or attach a photo/video.',true);
      if(body.length>2000 || (body && blocked.test(body)))return say('Please share a short, Christ-centered post that follows the JRM community guidelines.',true);
      if(fileNow && (!/^(image\/(jpeg|png|webp)|video\/(mp4|webm))$/.test(fileNow.type)||fileNow.size>20*1024*1024))return say('The selected file type or size is not supported.',true);
      const submit=form.querySelector('button[type="submit"]');if(submit){submit.disabled=true;submit.dataset.label=submit.textContent;submit.textContent='Publishing…';}
      let mediaPath=null,mediaType=null,mediaMime=null;
      try{
        const {data:authData,error:authError}=await sb.auth.getUser();
        if(authError||!authData.user||authData.user.id!==session.user.id)throw new Error('Your sign-in session expired. Please sign in again.');
        if(fileNow){
          const ext=fileNow.name.split('.').pop().toLowerCase().replace(/[^a-z0-9]/g,'')|| (fileNow.type.startsWith('image/')?'jpg':'mp4');
          mediaPath=session.user.id+'/'+Date.now()+'-'+Math.random().toString(36).slice(2,10)+'.'+ext;
          mediaType=fileNow.type.startsWith('image/')?'image':'video';mediaMime=fileNow.type;
          const uploaded=await sb.storage.from(BUCKET).upload(mediaPath,fileNow,{contentType:fileNow.type,upsert:false,cacheControl:'3600'});
          if(uploaded.error)throw uploaded.error;
        }
        const row={user_id:session.user.id,post_type:type,body:body||'Shared a photo or video.',status:'published',media_path:mediaPath,media_type:mediaType,media_mime:mediaMime};
        const inserted=await sb.from('community_posts').insert(row);
        if(inserted.error){if(mediaPath)await sb.storage.from(BUCKET).remove([mediaPath]);throw inserted.error;}
        form.elements.body.value='';file.value='';
        const preview=$('community-media-preview');if(preview){preview.hidden=true;preview.innerHTML='';}
        say('Your post is live on the JRM Community timeline.',false);
        await loadFeed();await updateQuota();
      }catch(err){console.error('JRM social publish:',err);say(err.message||'Your post could not be published. Please try again.',true);}
      finally{if(submit){submit.disabled=false;submit.textContent=submit.dataset.label||'Publish Post';}await updateQuota();}
    },true);
  }

  async function updateQuota(){
    if(!session)return;
    const start=new Date(manilaDate()+'T00:00:00+08:00').toISOString();
    const {count,error}=await sb.from('community_posts').select('id',{count:'exact',head:true}).eq('user_id',session.user.id).gte('created_at',start);
    const quota=$('community-post-quota');
    if(quota)quota.textContent=error?'Daily limit: 3 posts':Math.max(0,3-(count||0))+' of 3 posts remaining today (Philippine time)';
  }

  async function loadFeed(){
    const root=$('community-posts');if(!root||!session||loading)return;
    loading=true;
    try{
      const {data:posts,error}=await sb.from('community_posts').select('id,user_id,post_type,body,status,created_at,edited_at,group_id,media_path,media_type,media_mime,pinned_at').eq('status','published').order('created_at',{ascending:false}).limit(80);
      if(error)throw error;
      const rows=posts||[];rows.sort((a,b)=>(b.pinned_at?1:0)-(a.pinned_at?1:0)||new Date(b.created_at)-new Date(a.created_at));const ids=rows.map(p=>p.id), users=[...new Set(rows.map(p=>p.user_id))];
      if(!rows.length){root.innerHTML='<p class="community-muted">No posts yet. Share the first testimony, prayer, Scripture, photo or video.</p>';return;}
      const [profilesRes,likesRes,myLikesRes,followsRes,commentRes,myFollowRes,followsMeRes]=await Promise.all([
        sb.from('member_profiles').select('user_id,display_name,avatar_path,profile_public').in('user_id',users),
        sb.from('community_post_likes').select('post_id,user_id').in('post_id',ids),
        sb.from('community_post_likes').select('post_id').eq('user_id',session.user.id).in('post_id',ids),
        sb.from('community_follows').select('follower_id,followed_user_id').in('followed_user_id',users),
        sb.from('community_post_comments').select('id,post_id,user_id,body,created_at').eq('status','published').in('post_id',ids).order('created_at',{ascending:true}).limit(240),
        sb.from('community_follows').select('followed_user_id').eq('follower_id',session.user.id),
        sb.from('community_follows').select('follower_id',{count:'exact',head:true}).eq('followed_user_id',session.user.id)
      ]);
      const commentUserIds=[...new Set((commentRes.data||[]).map(x=>x.user_id))];
      const extraProfiles=commentUserIds.length?await sb.from('member_profiles').select('user_id,display_name,avatar_path,profile_public').in('user_id',commentUserIds):{data:[]};
      const profiles=new Map([...(profilesRes.data||[]),...(extraProfiles.data||[])].map(p=>[p.user_id,p]));
      following=new Set((myFollowRes.data||[]).map(x=>x.followed_user_id));
      renderSocialStats(followsMeResCount(followsMeRes),following.size);
      const liked=new Set((myLikesRes.data||[]).map(x=>x.post_id));
      const likeCount=new Map(), followerCount=new Map(), commentCount=new Map();
      (likesRes.data||[]).forEach(x=>likeCount.set(x.post_id,(likeCount.get(x.post_id)||0)+1));
      (followsRes.data||[]).forEach(x=>followerCount.set(x.followed_user_id,(followerCount.get(x.followed_user_id)||0)+1));
      (commentRes.data||[]).forEach(x=>commentCount.set(x.post_id,(commentCount.get(x.post_id)||0)+1));
      const commentsByPost=new Map();
      (commentRes.data||[]).forEach(x=>{const arr=commentsByPost.get(x.post_id)||[];arr.push(x);commentsByPost.set(x.post_id,arr);});
      const visible=currentFilter==='following'?rows.filter(p=>following.has(p.user_id)||p.user_id===session.user.id):rows;
      const cards=await Promise.all(visible.map(async p=>{
        const person=profiles.get(p.user_id)||{}, own=p.user_id===session.user.id, name=person.display_name||'JRM Member';
        let media='';
        if(p.media_path && p.media_type){
          const signed=await sb.storage.from(BUCKET).createSignedUrl(p.media_path,3600);
          if(!signed.error&&signed.data?.signedUrl){
            const url=escapeHtml(signed.data.signedUrl);
            media=p.media_type==='video'?'<div class="jrm-post-media"><video controls playsinline preload="metadata" src="'+url+'"></video></div>':'<div class="jrm-post-media"><img loading="lazy" src="'+url+'" alt="Photo shared by '+escapeHtml(name)+'"></div>';
          }else media='<p class="community-muted">Attachment is not available.</p>';
        }
        const recent=(commentsByPost.get(p.id)||[]).slice(-3).map(cm=>{
          const cp=profiles.get(cm.user_id)||{};
          return '<div class="jrm-comment"><strong>'+escapeHtml(cp.display_name||'JRM Member')+'</strong><span>'+escapeHtml(cm.body)+'</span><small>'+escapeHtml(fmt(cm.created_at))+'</small></div>';
        }).join('');
        return '<article class="community-post-card jrm-social-post '+(own?'is-own-post':'')+(p.pinned_at?' is-pinned-post':'')+'" data-post-id="'+p.id+'">'+(p.pinned_at?'<div class="community-pinned-label"><i class="fa-solid fa-thumbtack"></i> Pinned to your profile</div>':'')+
          '<div class="community-post-author"><img src="'+escapeHtml(person.avatar_path?sb.storage.from('jrm-avatars').getPublicUrl(person.avatar_path).data.publicUrl:'assets/brand/jrm-logo.png')+'" alt=""><div><strong>'+escapeHtml(name)+(own?' <span class="community-you-tag">You</span>':'')+'</strong><small>'+escapeHtml(fmt(p.created_at))+' · '+escapeHtml(p.post_type)+(p.edited_at?' · Edited':'')+'</small></div>'+

          (own?'<button type="button" class="text-button" data-pin-post="'+p.id+'">'+(p.pinned_at?'Unpin':'Pin')+'</button><button type="button" class="text-button" data-edit-post="'+p.id+'">Edit</button><button type="button" class="text-button danger" data-delete-post="'+p.id+'">Delete</button>':'')+'</div>'+
          (p.body?'<p class="community-post-body">'+escapeHtml(p.body).replace(/\n/g,'<br>')+'</p>':'')+media+
          '<div class="community-post-actions"><button type="button" data-like-post="'+p.id+'" class="'+(liked.has(p.id)?'is-liked':'')+'">♥ <span>'+(likeCount.get(p.id)||0)+'</span> Like</button><button type="button" data-share-post="'+p.id+'">↗ Share</button><span class="jrm-comment-count">'+(commentCount.get(p.id)||0)+' comments</span></div>'+
          '<div class="jrm-comments">'+recent+'<form class="jrm-comment-form" data-comment-post="'+p.id+'"><input name="body" maxlength="1000" required placeholder="Write a supportive comment…"><button type="submit">Comment</button></form></div></article>';
      }));
      root.innerHTML=cards.join('')||'<p class="community-muted">Your Following feed is empty. Follow members to see their updates here.</p>';

    }catch(err){console.error('JRM social feed:',err);root.innerHTML='<p class="community-muted">The community timeline could not be refreshed. Please try again.</p>';}
    finally{loading=false;}
  }

  async function loadSocialStats(){
    if(!session)return;
    const [followers,followingRows,posts]=await Promise.all([
      sb.from('community_follows').select('follower_id',{count:'exact',head:true}).eq('followed_user_id',session.user.id),
      sb.from('community_follows').select('followed_user_id').eq('follower_id',session.user.id),
      sb.from('community_posts').select('id',{count:'exact',head:true}).eq('user_id',session.user.id).eq('status','published')
    ]);
    renderSocialStats(followsMeResCount(followers), (followingRows.data||[]).length, followsMeResCount(posts));
  }
  function followsMeResCount(result){return Number(result&&result.count||0);}
  function renderSocialStats(followers,followingCount,postCount){
    const dashboard=$('community-dashboard');if(!dashboard)return;
    followers=Number.isFinite(Number(followers))?Number(followers):0;
    followingCount=Number.isFinite(Number(followingCount))?Number(followingCount):0;
    postCount=Number.isFinite(Number(postCount))?Number(postCount):0;
    let strip=$('jrm-social-profile-stats');
    if(!strip){strip=document.createElement('div');strip.id='jrm-social-profile-stats';strip.className='jrm-social-profile-stats';
      strip.innerHTML='<button type="button" data-social-filter="all"><strong id="jrm-social-follower-count">0</strong><span>Followers</span></button><button type="button" data-social-filter="following"><strong id="jrm-social-following-count">0</strong><span>Following</span></button><button type="button" data-community-target="community-feed"><strong id="jrm-social-post-count">—</strong><span>Posts</span></button>';
      const avatar=dashboard.querySelector('.profile-avatar-column');if(avatar)avatar.insertAdjacentElement('afterend',strip);else dashboard.prepend(strip);
    }
    $('jrm-social-follower-count').textContent=String(followers);
    $('jrm-social-following-count').textContent=String(followingCount);
    const postStat=$('community-stat-posts');if(postStat)postStat.textContent=String(postCount);$('jrm-social-post-count').textContent=String(postCount);
  }

  async function toggleFollow(userId,button){
    if(!session||userId===session.user.id)return;
    button.disabled=true;
    const isFollowing=following.has(userId);
    const result=isFollowing
      ? await sb.from('community_follows').delete().eq('follower_id',session.user.id).eq('followed_user_id',userId)
      : await sb.from('community_follows').insert({follower_id:session.user.id,followed_user_id:userId});
    if(result.error){say('Could not update Follow: '+result.error.message,true);button.disabled=false;return;}
    if(isFollowing)following.delete(userId);else following.add(userId);
    await Promise.all([loadFeed(),loadSocialStats()]);
    const modal=$('community-profile-view')?.querySelector('.community-profile-modal');
    if(modal?.dataset.profileUser===userId){const b=modal.querySelector('[data-follow-user]');if(b){b.textContent=following.has(userId)?'Following':'Follow';b.classList.toggle('is-following',following.has(userId));}}
  }

  function setupCheckins(){
    const host=$('community-feed');if(!host||$('community-discipleship-checkin'))return;
    const panel=document.createElement('section');panel.id='community-discipleship-checkin';panel.className='community-panel jrm-checkin-panel';
    panel.innerHTML='<div class="community-section-heading"><div><span class="eyebrow">Walk Together in the Word</span><h3>Daily Devotion Check-in</h3><p>Read the devotion, open the Holy Bible, then share a short reflection or answer with your group.</p></div></div>'+
      '<div class="jrm-checkin-links"><a class="btn btn-navy btn-sm" href="#devotion">Read Today’s Devotion</a><a class="btn btn-gold btn-sm" href="#bible">Open Holy Bible</a></div>'+
      '<form id="jrm-checkin-form" class="community-form jrm-checkin-form"><label>Discipleship group<select name="group_id" required><option value="">Loading your groups…</option></select></label><label>Scripture reference<input name="scripture_ref" maxlength="200" placeholder="e.g. John 15:1–8" required></label><label>What did God teach you today?<textarea name="reflection" rows="3" maxlength="4000" placeholder="Write your devotion reflection…"></textarea></label><label>Question / Answer<textarea name="question_answer" rows="3" maxlength="4000" placeholder="Answer today’s group question or ask for prayer…"></textarea></label><button class="btn btn-gold" type="submit">Submit Devotion Check-in</button><p id="jrm-checkin-status" class="community-status" role="status"></p></form>'+
      '<div id="jrm-checkin-progress" class="jrm-checkin-progress"><p class="community-muted">Your group check-ins will appear here.</p></div>';
    host.insertBefore(panel,host.firstChild);
    panel.querySelector('input[name="scripture_ref"]').required=false;
    panel.addEventListener('submit',async e=>{
      const form=e.target.closest('#jrm-checkin-form');if(!form)return;e.preventDefault();
      const f=form.elements,groupId=f.group_id.value,scripture=f.scripture_ref.value.trim(),reflection=f.reflection.value.trim(),answer=f.question_answer.value.trim();
      if(!groupId||(!scripture&&!reflection&&!answer))return checkinStatus('Add a Scripture reference, reflection, or answer.',true);
      const row={group_id:groupId,user_id:session.user.id,devotion_date:manilaDate(),scripture_ref:scripture,reflection,question_answer:answer,checked_in_at:new Date().toISOString(),updated_at:new Date().toISOString()};
      const {error}=await sb.from('discipleship_devotion_checkins').upsert(row,{onConflict:'group_id,user_id,devotion_date'});
      if(error)return checkinStatus('Could not save check-in: '+error.message,true);
      checkinStatus('Your devotion check-in has been saved.',false);await loadCheckins();
    });
    function checkinStatus(message,bad){const el=$('jrm-checkin-status');if(el){el.textContent=message;el.className='community-status'+(bad?' is-error':'');}}
  }

  async function loadCheckins(){
    if(!session)return;
    const form=$('jrm-checkin-form'),select=form?.elements.group_id,progress=$('jrm-checkin-progress');if(!select||!progress)return;
    const [groupsRes,membersRes]=await Promise.all([
      sb.from('discipleship_groups').select('id,name,leader_id').eq('is_open',true).order('name'),
      sb.from('discipleship_group_members').select('group_id,status').eq('user_id',session.user.id).eq('status','approved')
    ]);
    const joined=new Set((membersRes.data||[]).map(x=>x.group_id));
    const groups=(groupsRes.data||[]).filter(g=>g.leader_id===session.user.id||joined.has(g.id));
    if(!select.dataset.changeBound){select.dataset.changeBound='1';select.addEventListener('change',loadCheckins);}
    const previous=select.value;
    select.innerHTML='<option value="">Choose your group</option>'+groups.map(g=>'<option value="'+g.id+'">'+escapeHtml(g.name)+(g.leader_id===session.user.id?' · Leader':'')+'</option>').join('');
    if(groups.some(g=>g.id===previous))select.value=previous;else if(groups.length===1)select.value=groups[0].id;
    const groupId=select.value;
    if(!groupId){progress.innerHTML='<p class="community-muted">Join or create a discipleship group to start checking in.</p>';return;}
    const {data:checkins,error}=await sb.from('discipleship_devotion_checkins').select('id,user_id,devotion_date,scripture_ref,reflection,question_answer,checked_in_at').eq('group_id',groupId).order('devotion_date',{ascending:false}).limit(50);
    if(error){progress.innerHTML='<p class="community-muted">Check-in history is not available.</p>';return;}
    const isLeader=groups.find(g=>g.id===groupId)?.leader_id===session.user.id;
    const ids=[...new Set((checkins||[]).map(x=>x.user_id))];
    const {data:profiles}=ids.length?await sb.from('member_profiles').select('user_id,display_name').in('user_id',ids):{data:[]};
    const names=new Map((profiles||[]).map(p=>[p.user_id,p.display_name||'JRM Member']));
    progress.innerHTML='<div class="community-section-heading"><div><h4>'+(isLeader?'Group devotion progress':'My group check-ins')+'</h4><p>'+(checkins||[]).length+' check-in(s) recorded</p></div></div>'+
      ((checkins||[]).map(x=>'<article class="jrm-checkin-entry"><div><strong>'+escapeHtml(names.get(x.user_id)||'JRM Member')+'</strong><small>'+escapeHtml(x.devotion_date)+' · '+escapeHtml(x.scripture_ref||'Reflection')+'</small></div>'+(x.reflection?'<p>'+escapeHtml(x.reflection)+'</p>':'')+(x.question_answer?'<p><b>Q&amp;A:</b> '+escapeHtml(x.question_answer)+'</p>':'')+'</article>').join('')||'<p class="community-muted">No devotion check-ins yet.</p>');
  }

  function enhanceMemberDirectory(){
    const root=$('community-members');if(!root||!session)return;
    root.querySelectorAll('[data-view-profile]').forEach(button=>{
      const userId=button.dataset.viewProfile,card=button.closest('.community-member-card');
      if(!card||card.querySelector('[data-follow-user]')||userId===session.user.id)return;
      const follow=document.createElement('button');follow.type='button';follow.className='jrm-follow-button';follow.dataset.followUser=userId;follow.textContent=following.has(userId)?'Following':'Follow';card.appendChild(follow);
    });
  }
  function observeDirectory(){
    const root=$('community-members');if(!root||root.dataset.socialObserver)return;
    root.dataset.socialObserver='1';
    new MutationObserver(enhanceMemberDirectory).observe(root,{childList:true,subtree:true});
  }

  function start(userSession){
    session=userSession;
    if(channel){sb.removeChannel(channel);channel=null;}
    if(!session)return;
    setupComposer();setupCheckins();
    loadFeed();loadSocialStats();updateQuota();loadCheckins();
    channel=sb.channel('jrm-community-social-'+session.user.id)
      .on('postgres_changes',{event:'*',schema:'public',table:'community_posts'},()=>{loadFeed();updateQuota();})
      .on('postgres_changes',{event:'*',schema:'public',table:'community_post_likes'},loadFeed)
      .on('postgres_changes',{event:'*',schema:'public',table:'community_post_comments'},loadFeed)
      .on('postgres_changes',{event:'*',schema:'public',table:'community_follows'},loadFeed)
      .on('postgres_changes',{event:'*',schema:'public',table:'discipleship_devotion_checkins'},loadCheckins)
      .subscribe();
    const feed=$('community-feed');
    if(feed&&!$('jrm-social-feed-tools')){
      const tools=document.createElement('div');tools.id='jrm-social-feed-tools';tools.className='jrm-social-feed-tools';
      tools.innerHTML='<span>Community timeline</span><div><button type="button" data-social-filter="all" aria-pressed="true">All posts</button><button type="button" data-social-filter="following" aria-pressed="false">Following</button><button type="button" id="jrm-social-refresh">Refresh</button></div>';
      const posts=$('community-posts');if(posts)feed.insertBefore(tools,posts);
      tools.addEventListener('click',e=>{
        const filter=e.target.closest('[data-social-filter]');
        if(filter){currentFilter=filter.dataset.socialFilter;tools.querySelectorAll('[data-social-filter]').forEach(b=>b.setAttribute('aria-pressed',String(b===filter)));loadFeed();}
        if(e.target.closest('#jrm-social-refresh'))loadFeed();
      });
    }
  }

  document.addEventListener('click',async e=>{
    const pin=e.target.closest('[data-pin-post]');
    if(pin&&session){const card=pin.closest('[data-post-id]'),isPinned=card?.classList.contains('is-pinned-post');pin.disabled=true;const {error}=await sb.from('community_posts').update({pinned_at:isPinned?null:new Date().toISOString()}).eq('id',pin.dataset.pinPost).eq('user_id',session.user.id);if(error){say('Could not update pinned post: '+error.message,true);pin.disabled=false;}else{say(isPinned?'Post unpinned.':'Post pinned to the top of your timeline.',false);await loadFeed();}return;}
    const follow=e.target.closest('[data-follow-user]');
    if(follow){toggleFollow(follow.dataset.followUser,follow);return;}
  });
  document.addEventListener('submit',async e=>{
    const form=e.target.closest('[data-comment-post]');if(!form||!session)return;
    e.preventDefault();
    const body=form.elements.body.value.trim();if(!body||body.length>1000)return;
    if(blocked.test(body))return say('Please keep comments respectful and Christ-centered.',true);
    const {error}=await sb.from('community_post_comments').insert({post_id:form.dataset.commentPost,user_id:session.user.id,body,status:'published'});
    if(error)say('Could not add comment: '+error.message,true);else{form.reset();await loadFeed();}
  });
  const profileBox=$('community-profile-view');
  if(profileBox){
    new MutationObserver(()=>{
      if(profileBox.hidden)return;
      const modal=profileBox.querySelector('.community-profile-modal'),userId=modal?.dataset.profileUser;
      if(!modal||!userId||userId===session?.user.id||modal.querySelector('[data-follow-user]'))return;
      const btn=document.createElement('button');btn.type='button';btn.className='jrm-follow-button';btn.dataset.followUser=userId;btn.textContent=following.has(userId)?'Following':'Follow';
      modal.querySelector('.community-profile-head')?.appendChild(btn);
    }).observe(profileBox,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden']});
  }
  sb.auth.getSession().then(({data})=>start(data.session||null));
  sb.auth.onAuthStateChange((_event,s)=>setTimeout(()=>start(s||null),0));
})();