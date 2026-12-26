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

    const seen = async (name, run) => {
        report[name] = await attempt(async () => {
            const res = await run();
            const out = {info: res.info(), type: res.type, data: String(res.data).slice(0, 60)};
            try { out.blob = (await within(5000, res.blob())).size; } catch (e) { out.blob = `failed: ${e.message}`; }
            return out;
        });
        await say(`${name}: ${JSON.stringify(report[name])}`);
    };
    for (const code of [200, 201, 204, 302, 404, 405, 500]) {
        await seen(`get${code}`, () => ReactNativeBlobUtil.fetch('GET', `${BASE}/status/${code}?type=application/json`));
    }
    await seen('form405', () => ReactNativeBlobUtil.fetch('POST', `${BASE}/status/405?type=text/plain`, {}, [{name: 'a', data: 'x'}]));
    await seen('raw500', () => ReactNativeBlobUtil.fetch('POST', `${BASE}/status/500?type=image/png`, {}, 'x'));
    await seen('noType', () => ReactNativeBlobUtil.fetch('GET', `${BASE}/status/200`));
    await seen('file404', () => ReactNativeBlobUtil.config({fileCache: true}).fetch('GET', `${BASE}/status/404?type=text/html`));
    await seen('path200', () => ReactNativeBlobUtil.config({path: `${dir}${sep}down.txt`}).fetch('GET', `${BASE}/status/200?type=text/plain`));
    // Folders that do not exist yet, and the ones that do.
    const deep = `${dir}${sep}new-${Date.now()}`;
    report.writeText = await attempt(() => fs.writeFile(`${deep}${sep}a${sep}t.txt`, 'abc', 'utf8'));
    report.writeTextSize = await sizeOf(`${deep}${sep}a${sep}t.txt`);
    report.writeArray = await attempt(() => fs.writeFile(`${deep}${sep}b${sep}t.bin`, [1, 2, 3, 4], 'ascii'));
    report.writeArraySize = await sizeOf(`${deep}${sep}b${sep}t.bin`);
    report.append = await attempt(() => fs.appendFile(`${deep}${sep}a${sep}t.txt`, 'de', 'utf8'));
    report.appendSize = await sizeOf(`${deep}${sep}a${sep}t.txt`);
    report.emptyText = await attempt(() => fs.writeFile(`${deep}${sep}e.txt`, '', 'utf8'));
    report.emptyTextSize = await sizeOf(`${deep}${sep}e.txt`);
    report.emptyBase64 = await attempt(() => fs.writeFile(`${deep}${sep}a${sep}t.txt`, '', 'base64'));
    report.emptyBase64Size = await sizeOf(`${deep}${sep}a${sep}t.txt`);
    report.emptyArray = await attempt(() => fs.writeFile(`${deep}${sep}e.bin`, [], 'ascii'));
    report.emptyArraySize = await sizeOf(`${deep}${sep}e.bin`);
    report.badEncoding = await attempt(() => fs.writeFile(`${deep}${sep}bad.txt`, 'x', 'nonsense'));
    report.badEncodingSize = await sizeOf(`${deep}${sep}bad.txt`);
    report.underFile = await attempt(() => fs.writeFile(`${deep}${sep}a${sep}t.txt${sep}x`, 'abc', 'utf8'));
    await seen('refused', () => ReactNativeBlobUtil.fetch('GET', 'http://127.0.0.1:1/'));
    return report;
}

main().catch((e) => ({fatal: String(e && e.stack || e)}))
    .then((r) => global.fetch(`${BASE}/report`, {method: 'POST', headers: {'Content-Type': 'text/plain'}, body: JSON.stringify(r)}));

AppRegistry.registerComponent(appName, () => () => <View><Text>probe</Text></View>);
