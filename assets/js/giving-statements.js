/* JRM private giving statements: signed-in members see only their own confirmed records. */
(function () {
  'use strict';
  const cfg=window.JRM_CONFIG;
  if(!cfg||!window.supabase)return;
  const sb=window.JRM_SUPABASE||(window.JRM_SUPABASE=window.supabase.createClient(cfg.supabaseUrl,cfg.supabaseKey));
  const $=id=>document.getElementById(id);
  const panel=$('community-giving-statements');
  if(!panel)return;
  const periodSelect=$('community-giving-period');
  const status=$('community-giving-status');
  const rowsRoot=$('community-giving-rows');
  const csvButton=$('community-giving-csv');
  const pdfButton=$('community-giving-pdf');
  let session=null,records=[],period=1,rangeStart='',rangeEnd='';
  const esc=value=>String(value==null?'':value).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const money=value=>Number(value||0).toLocaleString('en-PH',{style:'currency',currency:'PHP',minimumFractionDigits:2,maximumFractionDigits:2});
  const dateText=value=>new Date(value).toLocaleDateString('en-PH',{timeZone:'Asia/Manila',year:'numeric',month:'short',day:'2-digit'});
  const dateTimeText=value=>new Date(value).toLocaleString('en-PH',{timeZone:'Asia/Manila',dateStyle:'medium',timeStyle:'short'});
  function manilaParts(){
    const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Manila',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
    const get=k=>Number(parts.find(p=>p.type===k).value);
    return {year:get('year'),month:get('month'),day:get('day')};
  }
  function startOfPeriod(months){
    const p=manilaParts(),index=p.year*12+(p.month-1)-months;
    const year=Math.floor(index/12),month=index-year*12+1;
    const day=Math.min(p.day,new Date(Date.UTC(year,month,0)).getUTCDate());
    return String(year).padStart(4,'0')+'-'+String(month).padStart(2,'0')+'-'+String(day).padStart(2,'0')+'T00:00:00+08:00';
  }
  function category(purpose){
    const p=String(purpose||'').toLowerCase();
    if(p.includes('tithe'))return 'Tithes';
    if(p.includes('offering'))return 'Offerings';
    return 'Other donations';
  }
  function showStatus(message,bad){
    status.textContent=message;
    status.className='community-status'+(bad?' is-error':'');
  }
  function totals(){
    const result={tithes:0,offerings:0,other:0,total:0};
    records.forEach(r=>{
      const amount=Number(r.amount)||0;
      const kind=category(r.giving_purpose);
      if(kind==='Tithes')result.tithes+=amount;
      else if(kind==='Offerings')result.offerings+=amount;
      else result.other+=amount;
      result.total+=amount;
    });
    return result;
  }
  function render(){
    const t=totals();
    $('community-giving-tithes').textContent=money(t.tithes);
    $('community-giving-offerings').textContent=money(t.offerings);
    $('community-giving-other').textContent=money(t.other);
    $('community-giving-total').textContent=money(t.total);
    rowsRoot.innerHTML=records.map(r=>'<tr><td>'+esc(dateText(r.created_at))+'</td><td><strong>'+esc(category(r.giving_purpose))+'</strong><small>'+esc(r.giving_purpose||'Giving')+'</small></td><td>'+esc(r.outreach_destination||'General JRM Ministry')+'</td><td>'+esc(r.payment_method==='bdo'?'BDO transfer':'InstaPay QR')+'</td><td>'+esc(r.receipt_reference||'—')+'</td><td class="numeric">'+esc(money(r.amount))+'</td></tr>').join('')||'<tr><td colspan="6" class="community-giving-empty">No confirmed giving records were found for this period.</td></tr>';
    csvButton.disabled=records.length===0;
    pdfButton.disabled=records.length===0;
  }
  async function load(){
    if(!session){records=[];render();showStatus('Sign in to view your private giving statement.',false);return;}
    period=Number(periodSelect.value)||1;
    rangeStart=startOfPeriod(period);
    const now=new Date();
    rangeEnd=now.toISOString();
    showStatus('Loading confirmed records…',false);
    csvButton.disabled=true;pdfButton.disabled=true;
    const {data,error}=await sb.from('donation_submissions')
      .select('id,created_at,amount,giving_purpose,outreach_destination,payment_method,receipt_reference,status')
      .eq('user_id',session.user.id)
      .eq('status','confirmed')
      .gte('created_at',rangeStart)
      .lte('created_at',rangeEnd)
      .order('created_at',{ascending:false})
      .limit(1000);
    if(error){
      records=[];render();
      showStatus('We could not load your statement. Please refresh or contact the JRM office. '+error.message,true);
      return;
    }
    records=(data||[]).filter(r=>r.status==='confirmed');
    render();
    const startLabel=dateText(rangeStart),endLabel=dateText(rangeEnd);
    showStatus('Statement period: '+startLabel+' to '+endLabel+'. '+records.length+' confirmed record(s).',false);
  }
  function csvCell(value){return '"'+String(value==null?'':value).replace(/"/g,'""')+'"';}
  function downloadCsv(){
    if(!records.length)return;
    const header=['Date','Category','Giving purpose','Designation','Payment method','Receipt reference','Confirmed amount (PHP)','Status'];
    const lines=[header].concat(records.map(r=>[dateTimeText(r.created_at),category(r.giving_purpose),r.giving_purpose||'Giving',r.outreach_destination||'General JRM Ministry',r.payment_method==='bdo'?'BDO transfer':'InstaPay QR',r.receipt_reference||'',Number(r.amount||0).toFixed(2),'Confirmed']));
    const blob=new Blob(['\uFEFF'+lines.map(line=>line.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8;'});
    const url=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=url;a.download='JRM-Giving-Statement-'+period+'-Month(s).csv';
    document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url);
  }
  function printStatement(){
    if(!records.length)return;
    const popup=window.open('','_blank');
    if(!popup){showStatus('Your browser blocked the statement window. Allow pop-ups for this site, then try again.',true);return;}
    const t=totals(),startLabel=dateText(rangeStart),endLabel=dateText(rangeEnd);
    const table=records.map(r=>'<tr><td>'+esc(dateText(r.created_at))+'</td><td>'+esc(category(r.giving_purpose))+' — '+esc(r.giving_purpose||'Giving')+'</td><td>'+esc(r.outreach_destination||'General JRM Ministry')+'</td><td>'+esc(r.payment_method==='bdo'?'BDO transfer':'InstaPay QR')+'</td><td>'+esc(r.receipt_reference||'—')+'</td><td class="amount">'+esc(money(r.amount))+'</td></tr>').join('');
    popup.document.open();
    popup.document.write('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>JRM Giving Statement</title><style>body{font:14px Arial,sans-serif;color:#172b40;margin:32px}h1{margin:0;color:#173b5e;font-size:24px}h2{font-size:17px;margin:24px 0 8px}.muted{color:#617386}.summary{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:22px 0}.summary div{border:1px solid #dbe3eb;padding:12px;border-radius:8px}.summary small{display:block;color:#617386}.summary strong{display:block;margin-top:6px;font-size:16px}table{width:100%;border-collapse:collapse;margin-top:16px;font-size:12px}th,td{padding:9px 7px;border-bottom:1px solid #dbe3eb;text-align:left;vertical-align:top}.amount{text-align:right;white-space:nowrap}.note{margin-top:24px;padding:12px;background:#f3f6f8;color:#526477;font-size:12px;line-height:1.5}@media print{body{margin:12mm}.summary{break-inside:avoid}tr{break-inside:avoid}}@media(max-width:650px){body{margin:16px}.summary{grid-template-columns:repeat(2,1fr)}table{font-size:10px}}</style></head><body><h1>Jesus Reigns Ministries</h1><p class="muted">Private Giving Statement</p><p><strong>Account:</strong> '+esc(session.user.email||'Signed-in member')+'<br><strong>Period:</strong> '+esc(startLabel)+' – '+esc(endLabel)+'<br><strong>Generated:</strong> '+esc(dateTimeText(new Date().toISOString()))+'</p><div class="summary"><div><small>Tithes</small><strong>'+esc(money(t.tithes))+'</strong></div><div><small>Offerings</small><strong>'+esc(money(t.offerings))+'</strong></div><div><small>Other donations</small><strong>'+esc(money(t.other))+'</strong></div><div><small>Total confirmed giving</small><strong>'+esc(money(t.total))+'</strong></div></div><h2>Confirmed giving records</h2><table><thead><tr><th>Date</th><th>Category / Purpose</th><th>Designation</th><th>Payment</th><th>Reference</th><th class="amount">Amount</th></tr></thead><tbody>'+table+'</tbody></table><p class="note">This personal statement includes only giving submissions marked confirmed by Jesus Reigns Ministries. Pending or unverified submissions and guest gifts not linked to this account are excluded. This is not an official tax receipt. Please contact the ministry office for corrections or official documentation.</p><script>window.addEventListener("load",function(){window.print();});<\/script></body></html>');
    popup.document.close();popup.focus();
  }
  periodSelect.addEventListener('change',load);
  $('community-giving-refresh').addEventListener('click',load);
  csvButton.addEventListener('click',downloadCsv);
  pdfButton.addEventListener('click',printStatement);
  sb.auth.getSession().then(({data})=>{session=data&&data.session||null;load();});
  sb.auth.onAuthStateChange((_event,next)=>{session=next||null;load();});
})();