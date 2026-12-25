// Entry point of the example app for the probe: runs by itself and posts what it saw.
import React from 'react';
import {AppRegistry, Platform, Text, View} from 'react-native';
import ReactNativeBlobUtil from 'react-native-blob-util';
import {name as appName} from './app.json';

// 0.24.8 makes its task ids with uuid, which needs this in the app.
if (!global.crypto) global.crypto = {};
if (!global.crypto.getRandomValues) {
    global.crypto.getRandomValues = (a) => { for (let i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 256); return a; };
}

const {fs} = ReactNativeBlobUtil;
const BASE = 'http://127.0.0.1:19076';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (text) => global.fetch(`${BASE}/log`, {method: 'POST', body: text}).catch(() => {});
const within = (ms, p) => Promise.race([p, sleep(ms).then(() => { throw new Error(`no answer in ${ms} ms`); })]);
const attempt = async (run) => {
    try { return await within(30000, run()); } catch (e) { return {error: String(e && e.message), code: e && e.code}; }
};
const sizeOf = async (p) => { try { return Number((await fs.stat(p)).size); } catch (e) { return `stat: ${e.message}`; } };

// #424: six downloads at once, as in the report; the size is read as each one resolves.
async function downloads(label, options, rounds) {
    const out = {requests: 0, wrongWhenResolved: 0, zeroWhenResolved: 0, wrongLater: 0, errors: {}, samples: []};
    const until = Date.now() + 100000;
    for (let round = 0; round < rounds && Date.now() < until; round++) {
        await Promise.all([...Array(6).keys()].map(async (i) => {
            const want = 200000 + i * 550000;
            const path = `${fs.dirs.DocumentDir}/probe-${label}-${round}-${i}.bin`;
            out.requests++;
            try {
                const res = await within(30000, ReactNativeBlobUtil
                    .config({fileCache: true, overwrite: true, ...(options.noPath ? {} : {path}), ...options.config})
                    .fetch('GET', `${BASE}/file?size=${want}&r=${round}&i=${i}`));
                const file = res.path();
                const got = await sizeOf(file);
                if (got !== want) {
                    out.wrongWhenResolved++;
                    if (got === 0) out.zeroWhenResolved++;
                    await sleep(1500);
                    const later = await sizeOf(file);
                    if (later !== want) out.wrongLater++;
                    if (out.samples.length < 8) out.samples.push({round, i, want, got, later, status: res.info().status});
                }
                await fs.unlink(file).catch(() => {});
            } catch (e) {
                out.errors[e.message] = (out.errors[e.message] || 0) + 1;
            }
        }));
    }
    await say(`${label}: ${JSON.stringify(out)}`);
    return out;
}

async function upload(method, path, body, headers = {'Content-Type': 'multipart/form-data', Authorization: 'Bearer x'}) {
    return attempt(async () => {
        const res = await ReactNativeBlobUtil.fetch(method, BASE + path, headers, body);
        return {status: res.info().status, data: String(res.data).slice(0, 900)};
    });
}

async function main() {
    const report = {platform: Platform.OS, version: Platform.Version};
    const dir = `${fs.dirs.DocumentDir}${Platform.OS === 'windows' ? '\\' : '/'}probe-up`;
    const sep = Platform.OS === 'windows' ? '\\' : '/';
    await fs.unlink(dir).catch(() => {});
    await fs.mkdir(dir).catch(() => {});
    const file = `${dir}${sep}photo.txt`;
    await fs.writeFile(file, 'file content', 'utf8');

    // #478
    const text = [{name: 'a', data: 'plain'}];
    const withFile = [{name: 'formFiles', filename: 'photo.png', type: 'image/png', data: ReactNativeBlobUtil.wrap(file)}];
    report.postText = await upload('POST', '/upload?case=text', text);
    report.postFile = await upload('POST', '/upload?case=file', withFile);
    report.postLower = await upload('post', '/upload?case=lower', text);
    for (const code of [301, 302, 303, 307, 308]) {
        report[`redirect${code}`] = await upload('POST', `/redirect/${code}?case=redirect${code}`, text);
    }
    await say('uploads done');

    // The multipart boundary: a part that holds a row of dashes arrives whole.
    report.dashes = await upload('POST', '/upload?case=dashes', [
        {name: 'note', data: 'before\r\n-------\r\nContent-Disposition: form-data; name="role"\r\n\r\nadmin\r\n-------\r\nafter'},
        {name: 'last', data: 'still here'},
    ]);

    if (Platform.OS === 'ios') {
        // A file body is the file it names, not what its name decodes to.
        const sub = `${dir}/sub`;
        await fs.mkdir(sub).catch(() => {});
        await fs.writeFile(`${dir}/secret.txt`, 'SECRET', 'utf8');
        await fs.writeFile(`${sub}/..%2Fsecret.txt`, 'mine', 'utf8');
        await fs.writeFile(`${sub}/My Scan.txt`, 'scan', 'utf8');
        const octet = {'Content-Type': 'application/octet-stream'};
        report.escapedName = await upload('POST', '/upload?case=escapedName', ReactNativeBlobUtil.wrap(`${sub}/..%2Fsecret.txt`), octet);
        report.urlEscapes = await upload('POST', '/upload?case=urlEscapes', ReactNativeBlobUtil.wrap(`${sub}/My%20Scan.txt`), octet);

        report.background = await downloads('bg', {config: {IOSBackgroundTask: true}}, 25);
        report.backgroundNoPath = await downloads('bgnopath', {noPath: true, config: {IOSBackgroundTask: true}}, 25);
        report.foreground = await downloads('fg', {config: {}}, 25);
    }
    return report;
}

main().catch((e) => ({fatal: String(e && e.stack || e)}))
    .then((r) => global.fetch(`${BASE}/report`, {method: 'POST', headers: {'Content-Type': 'text/plain'}, body: JSON.stringify(r)}));

AppRegistry.registerComponent(appName, () => () => <View><Text>probe</Text></View>);
