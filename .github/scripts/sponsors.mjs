import fs from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

const root = process.env.GITHUB_REPOSITORY || 'RonRadtke/react-native-blob-util';
const token = process.env.GITHUB_TOKEN;
const label = 'sponsor-priority-request';
const marker = 'Sponsor priority requested (public)';
const tiers = {Developer:15,Corporate:49,Business:149,Enterprise:399,'Strategic Partner':999};
const loginPattern = /^[a-zA-Z0-9][a-zA-Z0-9-]{0,38}$/;
const httpsUrl = /^https:\/\/[a-zA-Z0-9.-]+(?::[0-9]+)?(?:\/[a-zA-Z0-9_./%?&=+#~-]*)?$/;

export function eligible(config, active) {
    if (!Array.isArray(config)) throw new Error('Invalid recognition configuration');
    const seen = new Set();
    for (const e of config) {
        if (!e || typeof e.login !== 'string' || !loginPattern.test(e.login) || !Object.hasOwn(tiers,e.tier) ||
            e.publicConsent !== true || seen.has(e.login.toLowerCase())) throw new Error('Invalid or duplicate recognition entry');
        seen.add(e.login.toLowerCase());
        for (const k of ['website','logo']) {
            if (e[k] !== undefined && (typeof e[k] !== 'string' || !httpsUrl.test(e[k]))) throw new Error('Invalid HTTPS URL');
        }
        if (e.logo && !e.website) throw new Error('Logo requires website');
        if (e.priorityAuthors !== undefined && (!Array.isArray(e.priorityAuthors) ||
            e.priorityAuthors.some(a => typeof a !== 'string' || !loginPattern.test(a)))) throw new Error('Invalid priority authors');
    }
    return config.filter(e => {
        const s = active.get(e.login.toLowerCase());
        // Public API viewers may not see the tier. In that case the
        // maintainer-reviewed configuration is the source of tier eligibility.
        return s && s.privacyLevel === 'PUBLIC' && !s.isOneTimePayment &&
            (!s.tier || (s.tier.name === e.tier && s.tier.monthlyPriceInDollars === tiers[e.tier]));
    }).sort((a,b) => tiers[b.tier]-tiers[a.tier] || a.login.localeCompare(b.login));
}
export function replaceRegion(text, body) {
    const re = /<!-- BEGIN SPONSORS -->[\s\S]*?<!-- END SPONSORS -->/g;
    if ([...text.matchAll(re)].length !== 1) throw new Error('Expected exactly one sponsor region');
    return text.replace(re, () => '<!-- BEGIN SPONSORS -->\n'+body+(body?'\n':'')+'<!-- END SPONSORS -->');
}
export function render(entries, readme=false) {
    const lines=entries.filter(e=>!readme || tiers[e.tier]>=149).map(e=>{
        const url=e.website || 'https://github.com/'+e.login;
        const width=e.tier==='Strategic Partner'?200:e.tier==='Enterprise'?150:100;
        if(e.logo && tiers[e.tier]>=49) return '<a href="'+url.replaceAll('&','&amp;')+'"><img src="'+
            e.logo.replaceAll('&','&amp;')+'" alt="'+e.login+'" width="'+width+'" /></a>';
        return '- ['+e.login+']('+url+')';
    });
    return lines.join('\n\n') || (readme?'':'Thank you to everyone who supports react-native-blob-util.');
}
export function wantsPriority(issue, entries) {
    if(issue.pull_request || issue.state!=='open' || !issue.user || typeof issue.body!=='string') return false;
    if(!issue.body.split(/\r?\n/).some(line=>line.trim()===marker)) return false;
    const author=issue.user.login.toLowerCase();
    return entries.some(e=>tiers[e.tier]>=149 && (e.login.toLowerCase()===author ||
        (e.priorityAuthors||[]).some(a=>a.toLowerCase()===author)));
}
async function request(path, options={}) {
    const r=await fetch('https://api.github.com'+path,{...options,
        headers:{Accept:'application/vnd.github+json',Authorization:'Bearer '+token,
            'X-GitHub-Api-Version':'2022-11-28','Content-Type':'application/json'},
        signal:AbortSignal.timeout(30000)});
    if(!r.ok) throw new Error('GitHub API request failed: HTTP '+r.status);
    return r.status===204?null:r.json();
}
async function pages(path) {
    const out=[];
    for(let i=1;i<=100;i++){
        const data=await request(path+(path.includes('?')?'&':'?')+'per_page=100&page='+i);
        if(!Array.isArray(data)) throw new Error('Unexpected paginated response');
        out.push(...data);
        if(data.length<100) return out;
    }
    throw new Error('Pagination limit exceeded');
}
async function activeSponsors() {
    const result=new Map();
    const query='query($login:String!,$cursor:String){user(login:$login){sponsorshipsAsMaintainer(first:100,after:$cursor,activeOnly:true,includePrivate:false){nodes{privacyLevel isOneTimePayment tier{name monthlyPriceInDollars} sponsorEntity{... on User{login} ... on Organization{login}}} pageInfo{hasNextPage endCursor}}}}';
    let cursor=null;
    for(let i=0;i<100;i++){
        const r=await request('/graphql',{method:'POST',body:JSON.stringify({query,variables:{login:root.split('/')[0],cursor}})});
        if(r.errors?.length) throw new Error('Public sponsor GraphQL query failed; no sponsor changes made');
        const p=r.data?.user?.sponsorshipsAsMaintainer;
        if(!p || !Array.isArray(p.nodes)) throw new Error('Unexpected sponsor response');
        for(const n of p.nodes) if(n?.privacyLevel==='PUBLIC' && !n.isOneTimePayment && n.sponsorEntity?.login)
            result.set(n.sponsorEntity.login.toLowerCase(),n);
        if(!p.pageInfo.hasNextPage) return result;
        cursor=p.pageInfo.endCursor;
        if(!cursor) throw new Error('Missing sponsor cursor');
    }
    throw new Error('Sponsor pagination limit exceeded');
}
async function sync() {
    const config=JSON.parse(await fs.readFile('.github/sponsors/recognition.json','utf8'));
    const entries=eligible(config,config.length?await activeSponsors():new Map());
    const changes=[];
    for(const file of ['README.md','SPONSORING.md']){
        changes.push([file,replaceRegion(await fs.readFile(file,'utf8'),render(entries,file==='README.md'))]);
    }
    const issues=await pages('/repos/'+root+'/issues?state=open');
    const candidates=issues.filter(i=>wantsPriority(i,entries));
    const existing=issues.filter(i=>!i.pull_request && i.labels?.some(l=>l.name===label));
    if(candidates.length || existing.length){
        const labels=await pages('/repos/'+root+'/labels');
        if(!labels.some(l=>l.name===label)) await request('/repos/'+root+'/labels',{method:'POST',body:JSON.stringify({
            name:label,color:'D4C5F9',description:'Public opt-in sponsor triage request; maintainer review required'})});
        const wanted=new Set(candidates.map(i=>i.number)), present=new Set(existing.map(i=>i.number));
        for(const i of candidates) if(!present.has(i.number)) await request('/repos/'+root+'/issues/'+i.number+'/labels',
            {method:'POST',body:JSON.stringify({labels:[label]})});
        for(const i of existing) if(!wanted.has(i.number)) await request('/repos/'+root+'/issues/'+i.number+'/labels/'+label,{method:'DELETE'});
    }
    for(const [file,content] of changes) await fs.writeFile(file,content);
    console.log('Sponsor recognition and public priority-request labels refreshed.');
}
export function previousMonth(now=new Date()){
    return {start:new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()-1,1)),
        end:new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),1))};
}
function safe(text){
    return String(text??'').split(/\r?\n/)[0].slice(0,200).replace(/[&<>"'\\[\]()_*~\x60+"|#!]/g,c=>'&#'+c.charCodeAt(0)+';');
}
async function latestNpm(name){
    try{
        const r=await fetch('https://registry.npmjs.org/'+name+'/latest',{signal:AbortSignal.timeout(15000)});
        if(!r.ok) return 'Unavailable';
        const v=(await r.json()).version;
        return typeof v==='string'?safe(v):'Unavailable';
    }catch{return 'Unavailable';}
}
async function report(){
    const {start,end}=previousMonth(), month=start.toISOString().slice(0,7);
    const commits=(await pages('/repos/'+root+'/commits?sha=master&since='+start.toISOString()+
        '&until='+new Date(end.getTime()-1).toISOString())).filter(c=>{
        const t=new Date(c.commit?.committer?.date);return t>=start && t<end;});
    const releases=(await pages('/repos/'+root+'/releases')).filter(r=>!r.draft && r.published_at &&
        new Date(r.published_at)>=start && new Date(r.published_at)<end);
    const names=['react-native-blob-util','react-native','expo','react-native-windows'];
    const versions=await Promise.all(names.map(latestNpm));
    const ci=await request('/repos/'+root+'/actions/workflows/ci.yml/runs?branch=master&status=completed&per_page=1');
    const run=ci.workflow_runs?.[0];
    const lines=['# Development and compatibility update — '+month,'',
        'Draft for maintainer review. Public information only. Review breaking changes and roadmap notes before sending to sponsors.',
        '','## Development activity','','- '+commits.length+' commits on master in the previous UTC calendar month.',
        '- '+releases.length+' published releases.','','### Releases',''];
    if(!releases.length) lines.push('No releases published during this period.');
    for(const r of releases) lines.push('- '+safe(r.tag_name)+(r.prerelease?' (pre-release)':''));
    lines.push('','### Recent changes (up to 30 commits)','');
    for(const c of commits.slice(0,30)) if(/^[0-9a-f]{40}$/i.test(c.sha))
        lines.push('- ['+c.sha.slice(0,7)+'](https://github.com/'+root+'/commit/'+c.sha+') '+safe(c.commit?.message));
    lines.push('','## Compatibility watch','','Latest npm releases at report generation; these are not verified compatibility claims.','',
        '| Package | Latest version |','| --- | --- |',...names.map((n,i)=>'| '+n+' | '+versions[i]+' |'),
        '','[Published compatibility policy](https://github.com/'+root+'#compatibility)','');
    if(run && Number.isSafeInteger(run.id)) lines.push('Latest completed master CI: ['+safe(run.conclusion)+
        '](https://github.com/'+root+'/actions/runs/'+run.id+') on '+safe(run.head_sha?.slice(0,12))+
        '. This does not certify the latest npm versions.');
    else lines.push('No completed master CI run was returned.');
    lines.push('','## Maintainer review before distribution','','- Confirm planned breaking changes and upgrade guidance.',
        '- Add roadmap notes and poll questions if relevant.','- Verify compatibility claims against actual test results.',
        '- Send via the GitHub Sponsors dashboard; never include private sponsor data.','');
    const output=lines.join('\n');
    await fs.mkdir('sponsor-reports',{recursive:true});
    await fs.writeFile('sponsor-reports/'+month+'.md',output);
    if(process.env.GITHUB_STEP_SUMMARY) await fs.appendFile(process.env.GITHUB_STEP_SUMMARY,output);
    console.log('Public-safe report draft generated.');
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
    if(!token) throw new Error('GITHUB_TOKEN is required');
    if(process.argv[2]==='sync') await sync();
    else if(process.argv[2]==='report') await report();
    else throw new Error('Expected sync or report');
}
