const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const { once } = require('node:events');

const ts = require('typescript');

const mobileRoot = path.resolve(__dirname, '..');
const backendRoot = path.join(mobileRoot, 'backend');
const backendRequire = Module.createRequire(path.join(backendRoot, 'package.json'));

process.env.JWT_SECRET = 'isolated-phase9-safety-test-secret';

const express = backendRequire('express');
const mongoose = backendRequire('mongoose');
const jwt = backendRequire('jsonwebtoken');
const { MongoMemoryServer } = backendRequire('mongodb-memory-server');

const User = backendRequire('./models/user');
const { ensureAllCoursesSeeded } = backendRequire('./seed/fullstack-courses-seed');
const fullstackRoutes = backendRequire('./routes/fullstack.routes');

const PRODUCTION_URL = 'https://cwa-backend.onrender.com/api';

function transpileAndLoad(relPath, customRequireFn, extraGlobals = {}) {
  const absPath = path.resolve(mobileRoot, relPath);
  const source = fs.readFileSync(absPath, 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      jsx: ts.JsxEmit.React,
      esModuleInterop: true,
    },
    fileName: absPath,
  }).outputText;

  const mod = { exports: {} };
  const fn = new Function(
    'require',
    'module',
    'exports',
    '__filename',
    '__dirname',
    '__DEV__',
    transpiled
  );
  fn(
    customRequireFn,
    mod,
    mod.exports,
    absPath,
    path.dirname(absPath),
    extraGlobals.__DEV__ !== undefined ? extraGlobals.__DEV__ : global.__DEV__
  );
  return mod.exports;
}

async function withEnvAndDev({ isDev, envUrl }, fn) {
  const prevDev = global.__DEV__;
  const prevEnv = process.env.EXPO_PUBLIC_API_URL;
  global.__DEV__ = isDev;
  if (envUrl === undefined) {
    delete process.env.EXPO_PUBLIC_API_URL;
  } else {
    process.env.EXPO_PUBLIC_API_URL = envUrl;
  }
  try {
    return await fn();
  } finally {
    global.__DEV__ = prevDev;
    if (prevEnv === undefined) {
      delete process.env.EXPO_PUBLIC_API_URL;
    } else {
      process.env.EXPO_PUBLIC_API_URL = prevEnv;
    }
  }
}

function loadConfigFresh({ isDev }) {
  return transpileAndLoad(
    'src/constants/config.ts',
    (req) => {
      if (req === 'react-native') {
        return { Platform: { OS: 'ios' }, NativeModules: {} };
      }
      return require(req);
    },
    { __DEV__: isDev }
  );
}

function loadClientFresh({ isDev }) {
  const asyncStore = new Map();
  const AsyncStorageMock = {
    async getItem(k) {
      return asyncStore.has(k) ? asyncStore.get(k) : null;
    },
    async setItem(k, v) {
      asyncStore.set(k, String(v));
    },
    async removeItem(k) {
      asyncStore.delete(k);
    },
  };

  const cache = new Map();
  const resolveTs = (fromFile, req) => {
    const abs = path.resolve(path.dirname(fromFile), req);
    for (const candidate of [`${abs}.ts`, `${abs}.tsx`, abs]) {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate;
      }
    }
    return null;
  };

  const loadRel = (absPath) => {
    if (cache.has(absPath)) return cache.get(absPath).exports;
    const rel = path.relative(mobileRoot, absPath);
    const modExports = transpileAndLoad(
      rel,
      (req) => {
        if (req === '@react-native-async-storage/async-storage') return AsyncStorageMock;
        if (req === 'react-native') return { Platform: { OS: 'ios' }, NativeModules: {} };
        if (req === 'axios') return require('axios');
        if (req.startsWith('.')) {
          const target = resolveTs(absPath, req);
          if (target) return loadRel(target);
        }
        return require(req);
      },
      { __DEV__: isDev }
    );
    cache.set(absPath, { exports: modExports });
    return modExports;
  };

  const configMod = loadRel(path.resolve(mobileRoot, 'src/constants/config.ts'));
  const clientMod = loadRel(path.resolve(mobileRoot, 'src/api/client.ts'));
  return { configMod, clientMod };
}

// ---------------------------------------------------------------------------
// Minimal deterministic React hook + JSX tree test harness for TSX screens
// ---------------------------------------------------------------------------
function collectText(node) {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(collectText).join(' ');
  if (typeof node === 'object') {
    const parts = [];
    if (node.props && node.props.children !== undefined) {
      parts.push(collectText(node.props.children));
    }
    return parts.join(' ');
  }
  return '';
}

function findElements(node, predicate, out = []) {
  if (node == null || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    for (const child of node) findElements(child, predicate, out);
    return out;
  }
  if (predicate(node)) out.push(node);
  if (node.props && node.props.children !== undefined) {
    findElements(node.props.children, predicate, out);
  }
  return out;
}

function mountScreen(relPath, options = {}) {
  const store = new Map();
  const storageMock = {
    async getItem(k) {
      return store.has(k) ? store.get(k) : null;
    },
    async setItem(k, v) {
      store.set(k, String(v));
    },
    async removeItem(k) {
      store.delete(k);
    },
  };

  let currentUser = options.initialUser || null;
  let routeParams = options.routeParams || {};
  const alerts = [];

  let hookIndex = 0;
  const hooks = [];
  let pendingEffects = [];
  let focusCallback = null;
  let lastTree = null;
  let Component = null;

  const ReactStub = {
    createElement(type, props, ...children) {
      const normalizedChildren =
        children.length === 0
          ? props?.children
          : children.length === 1
            ? children[0]
            : children;
      return {
        type,
        props: {
          ...(props || {}),
          ...(normalizedChildren !== undefined ? { children: normalizedChildren } : {}),
        },
      };
    },
    Fragment: 'Fragment',
    useState(initial) {
      const idx = hookIndex++;
      if (!(idx in hooks)) {
        hooks[idx] = typeof initial === 'function' ? initial() : initial;
      }
      const setter = (val) => {
        const nextVal = typeof val === 'function' ? val(hooks[idx]) : val;
        if (!Object.is(hooks[idx], nextVal)) {
          hooks[idx] = nextVal;
        }
      };
      return [hooks[idx], setter];
    },
    useRef(initial) {
      const idx = hookIndex++;
      if (!(idx in hooks)) {
        hooks[idx] = { current: initial };
      }
      return hooks[idx];
    },
    useCallback(fn, deps) {
      const idx = hookIndex++;
      const prev = hooks[idx];
      if (!prev || depsChanged(prev.deps, deps)) {
        hooks[idx] = { fn, deps };
      }
      return hooks[idx].fn;
    },
    useEffect(fn, deps) {
      const idx = hookIndex++;
      const prev = hooks[idx];
      const changed = !prev || deps === undefined || depsChanged(prev.deps, deps);
      if (changed) {
        pendingEffects.push(() => {
          if (prev && typeof prev.cleanup === 'function') prev.cleanup();
          const cleanup = fn();
          hooks[idx] = { deps, cleanup };
        });
      }
    },
  };

  function depsChanged(prevDeps, nextDeps) {
    if (!prevDeps || !nextDeps || prevDeps.length !== nextDeps.length) return true;
    for (let i = 0; i < nextDeps.length; i += 1) {
      if (!Object.is(prevDeps[i], nextDeps[i])) return true;
    }
    return false;
  }

  const dummyComponent = (name) => name;
  const rnStub = {
    View: dummyComponent('View'),
    Text: dummyComponent('Text'),
    StyleSheet: { create: (s) => s },
    ScrollView: dummyComponent('ScrollView'),
    TouchableOpacity: dummyComponent('TouchableOpacity'),
    StatusBar: dummyComponent('StatusBar'),
    Image: dummyComponent('Image'),
    RefreshControl: dummyComponent('RefreshControl'),
    TextInput: dummyComponent('TextInput'),
    ActivityIndicator: dummyComponent('ActivityIndicator'),
    Platform: { OS: 'ios' },
    Dimensions: { get: () => ({ width: 390, height: 844 }) },
    Alert: {
      alert(title, message, buttons) {
        alerts.push({ title, message, buttons });
      },
    },
  };

  const tsCache = new Map();
  const resolveLocal = (fromFile, req) => {
    const abs = path.resolve(path.dirname(fromFile), req);
    for (const candidate of [`${abs}.tsx`, `${abs}.ts`, abs]) {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate;
      }
    }
    return null;
  };

  const loadModule = (absPath) => {
    if (tsCache.has(absPath)) return tsCache.get(absPath).exports;
    const rel = path.relative(mobileRoot, absPath);
    const modExports = transpileAndLoad(rel, (req) => {
      if (req === 'react') return { __esModule: true, default: ReactStub, ...ReactStub };
      if (req === 'react-native') return rnStub;
      if (req === 'react-native-safe-area-context') {
        return { SafeAreaView: dummyComponent('SafeAreaView') };
      }
      if (req === '@react-navigation/native') {
        return {
          useNavigation: () => ({ navigate: () => {}, goBack: () => {}, replace: () => {} }),
          useRoute: () => ({ params: routeParams }),
          useFocusEffect: (cb) => {
            focusCallback = cb;
          },
        };
      }
      if (req.endsWith('.png') || req.endsWith('.jpg') || req.endsWith('.webp')) {
        return 1;
      }
      if (req.endsWith('/store/AuthContext') || req.endsWith('../../store/AuthContext')) {
        return { useAuth: () => ({ user: currentUser }) };
      }
      if (req.endsWith('/services/storage') || req.endsWith('../../services/storage')) {
        return { storage: storageMock };
      }
      if (req.endsWith('/api/fullstackApi') || req.endsWith('../../api/fullstackApi')) {
        return {
          fullstackApi: options.fullstackApiMock,
          getLocalCompletedLessons:
            options.getLocalCompletedLessonsMock || (async () => []),
        };
      }
      if (req === '@react-native-clipboard/clipboard') {
        return { __esModule: true, default: { setString: () => {} } };
      }
      if (
        req.endsWith('/components/Icon') ||
        req.endsWith('/components/CertificateModal') ||
        req.endsWith('/components/VectorCheckmark') ||
        req.endsWith('/components/learning/CourseCompletionStreakModal')
      ) {
        return {
          Icon: dummyComponent('Icon'),
          CertificateModal: dummyComponent('CertificateModal'),
          VectorCheckmark: dummyComponent('VectorCheckmark'),
          CompletedBadge: dummyComponent('CompletedBadge'),
          CourseCompletionStreakModal: dummyComponent('CourseCompletionStreakModal'),
          __esModule: true,
        };
      }
      if (req === './PromptHeroBanner' || req === './PromptModuleCard') {
        return {
          PromptHeroBanner: dummyComponent('PromptHeroBanner'),
          PromptModuleCard: dummyComponent('PromptModuleCard'),
        };
      }
      if (req.startsWith('.')) {
        const target = resolveLocal(absPath, req);
        if (target) return loadModule(target);
      }
      return require(req);
    });
    tsCache.set(absPath, { exports: modExports });
    return modExports;
  };

  const screenExports = loadModule(path.resolve(mobileRoot, relPath));
  Component = options.exportName ? screenExports[options.exportName] : Object.values(screenExports)[0];
  assert.equal(typeof Component, 'function', `Expected component function in ${relPath}`);

  const render = () => {
    hookIndex = 0;
    pendingEffects = [];
    lastTree = Component({});
    const toRun = pendingEffects.slice();
    pendingEffects = [];
    for (const eff of toRun) eff();
    return lastTree;
  };

  return {
    render,
    setUser(u) {
      currentUser = u;
    },
    getTree() {
      return lastTree;
    },
    getStorage() {
      return store;
    },
    getAlerts() {
      return alerts;
    },
    triggerFocus() {
      if (typeof focusCallback === 'function') return focusCallback();
    },
  };
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function flushAsync() {
  for (let i = 0; i < 6; i += 1) {
    await new Promise((r) => setImmediate(r));
  }
}

const PROMPT_SLUGS = [
  'defining-personas',
  'adding-style-and-constraints',
  'audience-adaptation',
  'markdown-and-tables',
  'providing-examples-few-shot',
  'content-summarization',
  'altering-emotional-resonance',
  'dynamic-brainstorming',
  'chain-of-thought-reasoning',
  'preventing-hallucinations',
  'dynamic-meta-prompting',
  'secure-code-generation',
];

function makeCourse(totalLessons, slugPrefix) {
  return {
    _id: `course-${slugPrefix}`,
    slug: slugPrefix,
    title: slugPrefix,
    modules: [
      {
        _id: `mod-${slugPrefix}-1`,
        order: 1,
        title: 'Module 1',
        lessons: Array.from({ length: totalLessons }, (_, i) => ({
          _id: `507f1f77bcf86cd7994390${String(i + 10).padStart(2, '0')}`,
          slug:
            slugPrefix === 'prompt-engineering' && PROMPT_SLUGS[i]
              ? PROMPT_SLUGS[i]
              : `${slugPrefix}-lesson-${i + 1}`,
          title: `Lesson ${i + 1}`,
          order: i + 1,
          completed: false,
        })),
      },
    ],
  };
}

let db;
let server;

(async () => {
  try {
    // -----------------------------------------------------------------------
    // PART 1: API Configuration & Client Environment Guards
    // -----------------------------------------------------------------------
    await withEnvAndDev({ isDev: true, envUrl: undefined }, () => {
      const devMissing = loadConfigFresh({ isDev: true });
      assert.throws(
        () => devMissing.getDevApiBaseUrl(),
        /EXPO_PUBLIC_API_URL/,
        'Dev config must throw clearly when EXPO_PUBLIC_API_URL is unset'
      );
      assert.notEqual(
        devMissing.getApiBaseUrlConfigError(),
        null,
        'Dev config must expose configuration error when EXPO_PUBLIC_API_URL is unset'
      );
      assert.equal(devMissing.getOptionalApiBaseUrl(), '');
    });

    await withEnvAndDev({ isDev: true, envUrl: PRODUCTION_URL }, async () => {
      const devProdTarget = loadConfigFresh({ isDev: true });
      assert.throws(
        () => devProdTarget.getDevApiBaseUrl(),
        /Refusing to point a development build at the production API/i,
        'Dev config must refuse production Render URL fallback'
      );
      assert.equal(devProdTarget.getOptionalApiBaseUrl(), '');

      const { clientMod: devProdClientMod } = loadClientFresh({ isDev: true });
      await assert.rejects(
        () => devProdClientMod.apiClient.get('/fullstack/prompt-engineering/progress'),
        /Refusing to point a development build at the production API/i,
        'Dev apiClient pointing to production URL must reject rather than contacting production'
      );
    });

    await withEnvAndDev({ isDev: true, envUrl: undefined }, async () => {
      const { clientMod: devUnsetClientMod } = loadClientFresh({ isDev: true });
      await assert.rejects(
        () => devUnsetClientMod.apiClient.get('/fullstack/prompt-engineering/progress'),
        /EXPO_PUBLIC_API_URL/,
        'Unconfigured dev apiClient must fail cleanly before contacting any network host'
      );
    });

    await withEnvAndDev({ isDev: true, envUrl: 'http://127.0.0.1:5001/api' }, () => {
      const { configMod: devLocalCfg, clientMod: devLocalClientMod } = loadClientFresh({ isDev: true });
      assert.equal(devLocalCfg.CONFIG.API_BASE_URL, 'http://127.0.0.1:5001/api');
      assert.equal(devLocalCfg.getApiBaseUrlConfigError(), null);
      assert.equal(devLocalClientMod.apiClient.defaults.baseURL, 'http://127.0.0.1:5001/api');
    });

    await withEnvAndDev({ isDev: false, envUrl: undefined }, () => {
      const prodCfg = loadConfigFresh({ isDev: false });
      assert.equal(prodCfg.getDevApiBaseUrl(), PRODUCTION_URL);
      assert.equal(prodCfg.CONFIG.API_BASE_URL, PRODUCTION_URL);
      assert.equal(prodCfg.getApiBaseUrlConfigError(), null);
    });
    console.log('✓ 1. Dev/Prod API configuration & client isolation passed');

    // -----------------------------------------------------------------------
    // PART 2: Missing Canonical Course Data & No Sequential Guessing
    // -----------------------------------------------------------------------
    const loadSyncHelpers = (fullstackApiOverride = {}) => {
      const helperCache = new Map();
      const loadHelperTs = (absPath) => {
        if (helperCache.has(absPath)) return helperCache.get(absPath).exports;
        const rel = path.relative(mobileRoot, absPath);
        const modExports = transpileAndLoad(rel, (req) => {
          if (req === '../api/fullstackApi') return { fullstackApi: fullstackApiOverride };
          if (req.startsWith('.')) {
            const candidate = path.resolve(path.dirname(absPath), `${req}.ts`);
            if (fs.existsSync(candidate)) return loadHelperTs(candidate);
          }
          return require(req);
        });
        helperCache.set(absPath, { exports: modExports });
        return modExports;
      };
      return loadHelperTs(path.resolve(mobileRoot, 'src/utils/aiCourseSync.ts'));
    };

    const syncHelpers = loadSyncHelpers({});

    const mappedMissingCourse = syncHelpers.mapServerCourseProgressToStageIds(
      null,
      {
        courseSlug: 'context-engineering',
        completedLessonIds: ['507f1f77bcf86cd799439011', '507f1f77bcf86cd799439012'],
        completedCount: 4,
        totalLessons: 12,
        progressPercentage: 33,
        source: 'server',
      },
      12
    );
    assert.equal(mappedMissingCourse.verified, false);
    assert.deepEqual(mappedMissingCourse.stageIds, [], 'Must never guess sequential stage IDs [1..completedCount]');
    assert.ok(mappedMissingCourse.error);

    const lookupMissingCourse = syncHelpers.resolveStageCompletionStatus(
      null,
      {
        courseSlug: 'ai-automation',
        completedLessonIds: ['507f1f77bcf86cd799439011'],
        completedCount: 10,
        totalLessons: 49,
        progressPercentage: 20,
        source: 'server',
      },
      2
    );
    assert.equal(lookupMissingCourse.status, 'unknown', 'Must never assume stage 2 is done just because completedCount is 10');
    assert.equal(lookupMissingCourse.resolved, null);
    assert.ok(lookupMissingCourse.error);
    console.log('✓ 2. aiCourseSync helpers refuse sequential guessing when course data missing');

    // -----------------------------------------------------------------------
    // PART 3: Stale User A Response Guard Across Prompt, Context, and Automation Screens
    // -----------------------------------------------------------------------
    const tracks = [
      {
        name: 'PromptEngineeringScreen',
        file: 'src/screens/prompt/PromptEngineeringScreen.tsx',
        exportName: 'PromptEngineeringScreen',
        slug: 'prompt-engineering',
        total: 12,
        prefix: '@crackwithai_prompt_progress_',
      },
      {
        name: 'ContextEngineeringScreen',
        file: 'src/screens/context/ContextEngineeringScreen.tsx',
        exportName: 'ContextEngineeringScreen',
        slug: 'context-engineering',
        total: 12,
        prefix: '@crackwithai_context_progress_',
      },
      {
        name: 'AIAutomationScreen',
        file: 'src/screens/automation/AIAutomationScreen.tsx',
        exportName: 'AIAutomationScreen',
        slug: 'ai-automation',
        total: 49,
        prefix: '@crackwithai_automation_progress_',
      },
    ];

    for (const track of tracks) {
      const defUserAProgress = deferred();
      const courseObj = makeCourse(track.total, track.slug);
      let currentUserMock = 'user-A';

      const apiMock = {
        async getProgress() {
          if (currentUserMock === 'user-A') {
            return defUserAProgress.promise;
          }
          return {
            courseSlug: track.slug,
            completedLessonIds: [],
            completedLessonObjectIds: [],
            completedCount: 0,
            totalLessons: track.total,
            progressPercentage: 0,
            source: 'server',
          };
        },
        async getCourse() {
          return courseObj;
        },
        async getCertificate() {
          throw new Error('Backend cert unavailable');
        },
      };

      const harness = mountScreen(track.file, {
        exportName: track.exportName,
        initialUser: { _id: 'user-A', name: 'Alice' },
        fullstackApiMock: apiMock,
      });

      // Trigger User A load (in flight)
      harness.render();
      await flushAsync();

      // Switch to User B BEFORE User A resolves
      currentUserMock = 'user-B';
      harness.setUser({ _id: 'user-B', name: 'Bob' });
      harness.render();
      await flushAsync();

      // Now User A's stale response arrives claiming first 2 lessons are completed!
      defUserAProgress.resolve({
        courseSlug: track.slug,
        completedLessonIds: [
          courseObj.modules[0].lessons[0]._id,
          courseObj.modules[0].lessons[0].slug,
          courseObj.modules[0].lessons[1]._id,
          courseObj.modules[0].lessons[1].slug,
        ],
        completedLessonObjectIds: [
          courseObj.modules[0].lessons[0]._id,
          courseObj.modules[0].lessons[1]._id,
        ],
        completedCount: 2,
        totalLessons: track.total,
        progressPercentage: Math.round((2 / track.total) * 100),
        source: 'server',
      });
      await flushAsync();

      const treeAfterStale = harness.render();
      const userBStored = harness.getStorage().get(`${track.prefix}user-B`);
      const parsedB = userBStored ? JSON.parse(userBStored) : { completedStageIds: [] };
      assert.deepEqual(
        parsedB.completedStageIds,
        [],
        `${track.name}: stale User A response must NOT write User A lessons into User B storage`
      );
      const renderedText = collectText(treeAfterStale);
      assert.equal(
        renderedText.includes('2 of'),
        false,
        `${track.name}: User B screen must NOT display User A's 2 completed lessons`
      );
      assert.equal(
        renderedText.includes('Completed'),
        false,
        `${track.name}: User B screen must NOT display Completed state from stale User A response`
      );
    }
    console.log('✓ 3. Stale User A response guard verified on Prompt, Context, and AI Automation screens');

    // -----------------------------------------------------------------------
    // PART 4: Certificate API Failure -> No Placeholder IDs & Retryable Error
    // -----------------------------------------------------------------------
    for (const track of tracks) {
      const courseObj = makeCourse(track.total, track.slug);
      const allLessonObjectIds = courseObj.modules[0].lessons.map((l) => l._id);
      const allLessonIdsAndSlugs = courseObj.modules[0].lessons.flatMap((l) => [l._id, l.slug]);

      const apiMock = {
        async getProgress() {
          return {
            courseSlug: track.slug,
            completedLessonIds: allLessonIdsAndSlugs,
            completedLessonObjectIds: allLessonObjectIds,
            completedCount: track.total,
            totalLessons: track.total,
            progressPercentage: 100,
            source: 'server',
          };
        },
        async getCourse() {
          return courseObj;
        },
        async getCertificate() {
          const err = new Error('Certificate service down');
          err.status = 500;
          throw err;
        },
      };

      const harness = mountScreen(track.file, {
        exportName: track.exportName,
        initialUser: { _id: 'user-cert', name: 'Cert User' },
        fullstackApiMock: apiMock,
      });

      let tree = harness.render();
      await flushAsync();
      tree = harness.render();

      const certButtons = findElements(
        tree,
        (el) => typeof el.props?.onPress === 'function' && collectText(el).includes('View Official Certificate')
      );
      assert.ok(certButtons.length >= 1, `${track.name}: expected View Official Certificate button when 100% done`);

      await certButtons[0].props.onPress();
      await flushAsync();
      tree = harness.render();

      const text = collectText(tree);
      assert.match(text, /Retry/i, `${track.name}: expected Retry UI on certificate API failure`);
      assert.equal(
        /CWA-(PROMPT|CONTEXT|AUTO)-/.test(text),
        false,
        `${track.name}: must NEVER display fabricated placeholder certificate ID`
      );
      const modals = findElements(tree, (el) => el.type === 'CertificateModal');
      assert.equal(modals.length, 0, `${track.name}: CertificateModal must NOT open on certificate API failure`);
    }
    console.log('✓ 4. Certificate failure rejects placeholder IDs and shows Retry UI across all 3 screens');

    // -----------------------------------------------------------------------
    // PART 5: Screen Missing Canonical Course Data -> Unknown Status & Submission Blocked
    // -----------------------------------------------------------------------
    for (const track of [
      {
        name: 'PromptEngineeringScreen',
        file: 'src/screens/prompt/PromptEngineeringScreen.tsx',
        exportName: 'PromptEngineeringScreen',
        slug: 'prompt-engineering',
      },
      {
        name: 'ContextEngineeringScreen',
        file: 'src/screens/context/ContextEngineeringScreen.tsx',
        exportName: 'ContextEngineeringScreen',
        slug: 'context-engineering',
      },
      {
        name: 'AIAutomationScreen',
        file: 'src/screens/automation/AIAutomationScreen.tsx',
        exportName: 'AIAutomationScreen',
        slug: 'ai-automation',
      },
    ]) {
      const harness = mountScreen(track.file, {
        exportName: track.exportName,
        initialUser: { _id: 'user-missing', name: 'Missing Course User' },
        fullstackApiMock: {
          async getProgress() {
            return {
              courseSlug: track.slug,
              completedLessonIds: ['507f1f77bcf86cd799439011', 'defining-personas'],
              completedLessonObjectIds: ['507f1f77bcf86cd799439011'],
              completedCount: 5,
              totalLessons: track.slug === 'ai-automation' ? 49 : 12,
              progressPercentage: 40,
              source: 'server',
            };
          },
          async getCourse() {
            return null;
          },
          async getCertificate() {
            throw new Error('Should not call cert');
          },
        },
      });
      harness.getStorage().set(
        `@crackwithai_prompt_progress_user-missing`,
        JSON.stringify({ completedStageIds: [1, 2, 3] })
      );

      harness.render();
      await flushAsync();
      const tree = harness.render();

      const text = collectText(tree);
      assert.match(text, /Status unverified/i, `${track.name}: must show unverified status when course data is missing`);
      assert.match(text, /Retry/i, `${track.name}: must offer Retry when course data is missing`);
      assert.equal(
        /5 of /.test(text),
        false,
        `${track.name}: must NOT guess completed module counts when canonical course data is missing`
      );
    }

    for (const detail of [
      {
        name: 'ContextStageDetailScreen',
        file: 'src/screens/context/ContextStageDetailScreen.tsx',
        exportName: 'ContextStageDetailScreen',
        slug: 'context-engineering',
        stageId: 2,
      },
      {
        name: 'AIAutomationStageDetailScreen',
        file: 'src/screens/automation/AIAutomationStageDetailScreen.tsx',
        exportName: 'AIAutomationStageDetailScreen',
        slug: 'ai-automation',
        stageId: 8,
      },
    ]) {
      const completeCalls = [];
      const harness = mountScreen(detail.file, {
        exportName: detail.exportName,
        initialUser: { _id: 'user-detail', name: 'Detail User' },
        routeParams: { stageId: detail.stageId },
        fullstackApiMock: {
          async getProgress() {
            return {
              courseSlug: detail.slug,
              completedLessonIds: ['507f1f77bcf86cd799439011'],
              completedCount: 10,
              totalLessons: 49,
              progressPercentage: 20,
              source: 'server',
            };
          },
          async getCourse() {
            return null;
          },
          async completeLesson(...args) {
            completeCalls.push(args);
          },
        },
      });

      harness.render();
      await flushAsync();
      let tree = harness.render();

      const practiceTabBtn = findElements(
        tree,
        (el) =>
          typeof el.props?.onPress === 'function' &&
          collectText(el).includes('Practice Space')
      )[0];
      assert.ok(practiceTabBtn, `${detail.name}: expected Practice Space tab`);
      practiceTabBtn.props.onPress();
      tree = harness.render();

      const text = collectText(tree);

      assert.equal(
        text.includes('Completed ✓'),
        false,
        `${detail.name}: stage ${detail.stageId} must NOT guess completion when completedCount=10 and course=null`
      );
      assert.match(text, /Retry/i, `${detail.name}: must render Retry banner when canonical course is unavailable`);

      const submitBtn = findElements(
        tree,
        (el) =>
          typeof el.props?.onPress === 'function' &&
          collectText(el).includes('Canonical Mapping Unavailable')
      )[0];
      assert.ok(submitBtn, `${detail.name}: expected disabled Canonical Mapping Unavailable button`);
      assert.equal(submitBtn.props.disabled, true, `${detail.name}: submission button must be disabled`);

      await submitBtn.props.onPress();
      assert.equal(
        completeCalls.length,
        0,
        `${detail.name}: must NEVER call completeLesson (including numeric "${detail.stageId}") without canonical ObjectId`
      );
    }
    // PromptStageDetailScreen missing course data check
    {
      const promptCalls = [];
      const promptDetail = mountScreen('src/screens/prompt/PromptStageDetailScreen.tsx', {
        exportName: 'PromptStageDetailScreen',
        initialUser: { _id: 'user-prompt-detail', name: 'Prompt Detail User' },
        routeParams: { stageId: 1 },
        fullstackApiMock: {
          async getProgress() {
            return {
              courseSlug: 'prompt-engineering',
              completedLessonIds: ['507f1f77bcf86cd799439011'],
              completedCount: 5,
              totalLessons: 12,
              progressPercentage: 42,
              source: 'server',
            };
          },
          async getCourse() {
            return null;
          },
          async completeLesson(...args) {
            promptCalls.push(args);
          },
        },
      });

      promptDetail.render();
      await flushAsync();
      let tree = promptDetail.render();
      const practiceTab = findElements(
        tree,
        (el) => typeof el.props?.onPress === 'function' && collectText(el).includes('Practice')
      )[0];
      assert.ok(practiceTab, 'PromptStageDetailScreen: expected Practice tab');
      practiceTab.props.onPress();
      tree = promptDetail.render();

      const text = collectText(tree);
      assert.match(text, /Retry/i, 'PromptStageDetailScreen: must render Retry when canonical course is unavailable');
      const unavailableBtn = findElements(
        tree,
        (el) => typeof el.props?.onPress === 'function' && collectText(el).includes('Unavailable')
      )[0];
      assert.ok(unavailableBtn, 'PromptStageDetailScreen: expected disabled Unavailable button');
      assert.equal(unavailableBtn.props.disabled, true);
      await unavailableBtn.props.onPress();
      assert.equal(promptCalls.length, 0, 'PromptStageDetailScreen: must block submission when canonical ObjectId is missing');
    }
    console.log('✓ 5. Missing canonical course data shows unknown status & blocks submission cleanly');

    // -----------------------------------------------------------------------
    // PART 5B: userApi No Fake Fallback + Canonical Learning Streak Consistency
    // -----------------------------------------------------------------------
    {
      const normMod = transpileAndLoad('src/utils/courseNormalization.ts', (r2) => {
        if (r2 === '@react-native-async-storage/async-storage') {
          return { getItem: async () => null, setItem: async () => {} };
        }
        if (r2 === '../data/fullstackHtmlData') {
          return transpileAndLoad('src/data/fullstackHtmlData.ts', (r3) => require(r3));
        }
        return require(r2);
      });
      assert.equal(
        normMod.resolveCanonicalLearningStreak({ user: { learningStreak: 4, streak: 2 } }, { streak: 0 }),
        4
      );
      assert.equal(
        normMod.resolveCanonicalLearningStreak({ streak: 3 }, { learningStreak: 1 }),
        3
      );
      assert.equal(
        normMod.resolveCanonicalLearningStreak(null, { learningStreak: 2 }),
        2
      );
      assert.equal(normMod.resolveCanonicalLearningStreak(null, null), 0);

      const userApiMod = transpileAndLoad('src/api/userApi.ts', (req) => {
        if (req === './client') {
          return {
            __esModule: true,
            default: {
              async get() {
                throw new Error('Backend offline');
              },
              async put() {
                throw new Error('Backend offline');
              },
            },
          };
        }
        if (req === '../services/storage') {
          return { storage: { getUser: async () => null, saveUser: async () => {} } };
        }
        return require(req);
      });

      await assert.rejects(() => userApiMod.userApi.getDashboard(), /Backend offline/);
      await assert.rejects(() => userApiMod.userApi.getProfile(), /Backend offline/);
      await assert.rejects(() => userApiMod.userApi.updateProfile({ name: 'Test' }), /Backend offline/);
    }
    console.log('✓ 5B. userApi fails loudly without fake stats & resolveCanonicalLearningStreak matches Web');

    // -----------------------------------------------------------------------
    // PART 6: Backend Certificate Endpoint Integration (MongoMemoryServer)
    // -----------------------------------------------------------------------
    db = await MongoMemoryServer.create({ instance: { ip: '127.0.0.1' } });
    await mongoose.connect(db.getUri());
    await ensureAllCoursesSeeded();

    const app = express();
    app.use(express.json());
    app.use('/api/fullstack', fullstackRoutes);

    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const baseUrl = `http://127.0.0.1:${server.address().port}/api`;

    const testUser = await User.create({
      fullName: 'Phase Nine Cert Tester',
      email: 'phase9-cert@test.local',
      password: 'Password123!',
      role: 'user',
      isVerified: true,
      isActive: true,
    });
    const token = jwt.sign({ id: testUser._id.toString(), role: 'user' }, process.env.JWT_SECRET, { expiresIn: '1h' });

    const axios = require('axios');
    const api = axios.create({
      baseURL: baseUrl,
      headers: { Authorization: `Bearer ${token}` },
    });

    const certClient = loadSyncHelpers({
      async getCertificate(slug) {
        const res = await api.get(`/fullstack/${slug}/certificate`);
        return res.data.certificate || res.data.data || res.data;
      },
    });

    await assert.rejects(
      () => certClient.fetchCanonicalCertificate('prompt-engineering', 'Prompt Engineering Mastery', 'Phase Nine'),
      'Incomplete course must fail certificate verification rather than creating placeholder'
    );

    const promptCourseRes = await api.get('/fullstack/prompt-engineering/course');
    const promptCourse = promptCourseRes.data.data || promptCourseRes.data.course || promptCourseRes.data;
    const lessons = promptCourse.modules.flatMap((m) => m.lessons);
    for (const lesson of lessons) {
      await api.post('/fullstack/prompt-engineering/progress/complete-lesson', {
        lessonId: lesson._id,
      });
    }

    const realCert = await certClient.fetchCanonicalCertificate(
      'prompt-engineering',
      'Prompt Engineering Mastery',
      'Phase Nine'
    );
    assert.ok(realCert.certificateNumber);
    assert.equal(realCert.course, 'prompt-engineering');
    assert.equal(realCert.recipientName, 'Phase Nine Cert Tester');
    console.log('✓ 6. Backend canonical certificate enforcement verified against MongoMemoryServer');

    console.log('\nALL PHASE 9 MOBILE SAFETY TESTS PASSED');
  } finally {
    if (server) {
      await new Promise((r) => server.close(r));
    }
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    if (db) {
      await db.stop();
    }
  }
})();
