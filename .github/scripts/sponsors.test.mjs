import test from 'node:test';
import assert from 'node:assert/strict';
import {eligible,render,replaceRegion,wantsPriority,previousMonth} from './sponsors.mjs';
const config=[{login:'ExampleCo',tier:'Business',publicConsent:true,website:'https://example.com',logo:'https://example.com/logo.png',priorityAuthors:['DevOne']},{login:'Individual',tier:'Developer',publicConsent:true}];
const publicSponsor={privacyLevel:'PUBLIC',isOneTimePayment:false};
const active=new Map([['exampleco',publicSponsor],['individual',publicSponsor]]);
test('invalid configuration and unsafe URLs are rejected',()=>{
    assert.throws(()=>eligible([{...config[0],publicConsent:false}],active));
    assert.throws(()=>eligible([config[0],{...config[0],login:'exampleco'}],active));
    assert.throws(()=>eligible([{...config[0],logo:'javascript:alert(1)'}],active));
});
test('recognition excludes private, inactive, one-time and changed visible tiers',()=>{
    assert.equal(eligible(config,active).length,2);
    for(const sponsor of [{...publicSponsor,privacyLevel:'PRIVATE'},{...publicSponsor,isOneTimePayment:true},
        {...publicSponsor,tier:{name:'Corporate',monthlyPriceInDollars:49}}]){
        assert.deepEqual(eligible(config,new Map([['exampleco',sponsor]])),[]);
    }
    assert.deepEqual(eligible(config,new Map()),[]);
});
test('README contains only business and higher; region preserves surrounding text',()=>{
    const entries=eligible(config,active);
    assert.match(render(entries,true),/ExampleCo/);
    assert.doesNotMatch(render(entries,true),/Individual/);
    assert.match(render(entries),/Individual/);
    assert.equal(replaceRegion('a\n<!-- BEGIN SPONSORS -->\nold\n<!-- END SPONSORS -->\nb','new'),
        'a\n<!-- BEGIN SPONSORS -->\nnew\n<!-- END SPONSORS -->\nb');
    assert.throws(()=>replaceRegion('no region','new'));
});
test('priority requires verified public sponsor or approved delegate and explicit request',()=>{
    const entries=eligible(config,active);
    const issue={state:'open',user:{login:'DevOne'},body:'Details\nSponsor priority requested (public)'};
    assert.equal(wantsPriority(issue,entries),true);
    assert.equal(wantsPriority({...issue,user:{login:'Stranger'}},entries),false);
    assert.equal(wantsPriority({...issue,user:{login:'Individual'}},entries),false);
    assert.equal(wantsPriority({...issue,body:'No opt-in'},entries),false);
    assert.equal(wantsPriority({...issue,pull_request:{}},entries),false);
    assert.equal(wantsPriority(issue,[]),false);
});
test('previous month handles year boundary in UTC',()=>{
    const {start,end}=previousMonth(new Date('2027-01-01T04:00:00Z'));
    assert.equal(start.toISOString(),'2026-12-01T00:00:00.000Z');
    assert.equal(end.toISOString(),'2027-01-01T00:00:00.000Z');
});
