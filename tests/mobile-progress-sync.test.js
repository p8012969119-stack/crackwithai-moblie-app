const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const { once } = require('node:events');

const ts = require('typescript');
const axios = require('axios');

const mobileRoot = path.resolve(__dirname, '..');
const backendRoot = path.join(mobileRoot, 'backend');
const backendRequire = Module.createRequire(path.join(backendRoot, 'package.json'));

process.env.JWT_SECRET = 'isolated-mobile-sync-test-secret';

const express = backendRequire('express');
const mongoose = backendRequire('mongoose');
const jwt = backendRequire('jsonwebtoken');
const { MongoMemoryServer } = backendRequire('mongodb-memory-server');

const User = backendRequire('./models/user');
const UserProgress = backendRequire('./models/userprogress');
const { ensureAllCoursesSeeded } = backendRequire('./seed/fullstack-courses-seed');
const fullstackRoutes = backendRequire('./routes/fullstack.routes');

// ---------------------------------------------------------------------------
// 1. In-memory AsyncStorage mock (inspectable across user switches & offline)
// ---------------------------------------------------------------------------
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
  async clear() {
    asyncStore.clear();
  },
};

// ---------------------------------------------------------------------------
// 2. Dynamic Axios apiClient backed by test Express server + failure switches
// ---------------------------------------------------------------------------
let currentBaseUrl = '';
let forcedPostError = null; // null | { code?: string, status?: number, message: string }
let forcedGetError = null;
const recordedRequests = [];

function createMockAxiosClient() {
  const client = axios.create({ timeout: 10000 });
  return {
    async get(url, config = {}) {
      recordedRequests.push({ method: 'GET', url, timeout: config.timeout });
      if (forcedGetError) {
        const err = new Error(forcedGetError.message);
        err.code = forcedGetError.code;
        err.status = forcedGetError.status;
        throw err;
      }
      const token = await AsyncStorageMock.getItem('@crackwithai_auth_token');
      try {
        return await client.get(`${currentBaseUrl}${url}`, {
          ...config,
          headers: {
            ...(config.headers || {}),
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
        });
      } catch (axErr) {
        const wrapped = new Error(axErr.response?.data?.message || axErr.message);
        wrapped.status = axErr.response?.status;
        wrapped.response = axErr.response;
        wrapped.code = axErr.code;
        throw wrapped;
      }
    },
    async post(url, body, config = {}) {
      recordedRequests.push({ method: 'POST', url, body, timeout: config.timeout });
      if (forcedPostError) {
        const err = new Error(forcedPostError.message);
        err.code = forcedPostError.code;
        err.status = forcedPostError.status;
        throw err;
      }
      const token = await AsyncStorageMock.getItem('@crackwithai_auth_token');
      try {
        return await client.post(`${currentBaseUrl}${url}`, body, {
          ...config,
          headers: {
            ...(config.headers || {}),
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
        });
      } catch (axErr) {
        const wrapped = new Error(axErr.response?.data?.message || axErr.message);
        wrapped.status = axErr.response?.status;
        wrapped.response = axErr.response;
        wrapped.code = axErr.code;
        throw wrapped;
      }
    },
  };
}

const mockApiClient = createMockAxiosClient();

// ---------------------------------------------------------------------------
// 3. Minimal TypeScript loader for real CWA-MobileApp/src modules
// ---------------------------------------------------------------------------
const tsCache = new Map();
function loadTsModule(relPath) {
  const absPath = path.resolve(mobileRoot, relPath);
  if (tsCache.has(absPath)) return tsCache.get(absPath).exports;

  const mod = { exports: {} };
  tsCache.set(absPath, mod);

  const source = fs.readFileSync(absPath, 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
    fileName: absPath,
  }).outputText;

  const customRequire = (request) => {
    if (request === '@react-native-async-storage/async-storage') return AsyncStorageMock;
    if (request === 'react-native') return { Platform: { OS: 'ios' }, NativeModules: {} };
    if (request === './client' && absPath.includes(`${path.sep}api${path.sep}`)) {
      return { __esModule: true, default: mockApiClient, apiClient: mockApiClient };
    }
    if (request === './authApi' && absPath.includes(`${path.sep}services${path.sep}`)) {
      return { authApi: { getProfile: async () => ({ success: true, data: null }) } };
    }
    if (request.startsWith('.')) {
      const candidateTs = path.resolve(path.dirname(absPath), `${request}.ts`);
      if (fs.existsSync(candidateTs)) {
        return loadTsModule(path.relative(mobileRoot, candidateTs));
      }
      const candidateTsx = path.resolve(path.dirname(absPath), `${request}.tsx`);
      if (fs.existsSync(candidateTsx)) {
        return loadTsModule(path.relative(mobileRoot, candidateTsx));
      }
    }
    return require(request);
  };

  const fn = new Function('require', 'module', 'exports', '__filename', '__dirname', transpiled);
  fn(customRequire, mod, mod.exports, absPath, path.dirname(absPath));
  return mod.exports;
}

const validHtml1 =
  '<!DOCTYPE html><html><head><title>L1</title></head><body><h1>Hello World</h1><p>Learning HTML on Mobile.</p></body></html>';
const validHtml2 =
  '<!DOCTYPE html><html><body><h2>Elements</h2><p>Paragraph one.</p><p>Paragraph two.</p></body></html>';

let db;
let server;

(async () => {
  db = await MongoMemoryServer.create({ instance: { ip: '127.0.0.1' } });
  await mongoose.connect(db.getUri());
  await ensureAllCoursesSeeded();

  const [userA, userB] = await Promise.all([
    User.create({
      fullName: 'Mobile Sync User A',
      email: 'mobile-user-a@example.invalid',
      password: 'isolated-password-a',
      isVerified: true,
      isActive: true,
    }),
    User.create({
      fullName: 'Mobile Sync User B',
      email: 'mobile-user-b@example.invalid',
      password: 'isolated-password-b',
      isVerified: true,
      isActive: true,
    }),
  ]);

  const tokenA = jwt.sign({ id: String(userA._id), role: 'user' }, process.env.JWT_SECRET, { expiresIn: '1h' });
  const tokenB = jwt.sign({ id: String(userB._id), role: 'user' }, process.env.JWT_SECRET, { expiresIn: '1h' });

  const app = express();
  app.use(express.json({ limit: '100kb' }));
  app.use('/api/fullstack', fullstackRoutes);

  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  currentBaseUrl = `http://127.0.0.1:${server.address().port}/api`;

  const {
    fullstackApi,
    getConfirmedProgressSnapshot,
    getLocalCompletedLessons,
    getPendingCompletions,
  } = loadTsModule('src/api/fullstackApi.ts');
  const { storage } = loadTsModule('src/services/storage.ts');
  const { clearSession } = loadTsModule('src/services/session.ts');
  const { cacheCourseData, getCachedCourse } = loadTsModule('src/utils/courseNormalization.ts');

  // -------------------------------------------------------------------------
  // 1. Legacy unscoped progress preservation (must NOT leak to User A or B)
  // -------------------------------------------------------------------------
  console.log('1. Testing legacy unscoped progress preservation & unauthenticated guard...');
  await AsyncStorageMock.setItem('@cwa_completed_lessons_html', JSON.stringify(['lesson-1-1', 'lesson-1-2']));

  const guestProg = await fullstackApi.getProgress('html');
  assert.equal(guestProg.completedCount, 0);
  assert.deepEqual(guestProg.completedLessonIds, []);
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(asyncStore.has('@cwa_completed_lessons_html'), 'Legacy data must NOT be deleted');
  assert.ok(asyncStore.has('@cwa_legacy_unscoped_archive_html'), 'Legacy archive snapshot must exist');

  // -------------------------------------------------------------------------
  // 2. User A login, Cold-Start timeout >= 45s, Real backend lessons fetched
  // -------------------------------------------------------------------------
  console.log('2. Testing User A server-confirmed progress & cold-start timeout...');
  await storage.saveToken(tokenA);
  await storage.saveUser({ _id: String(userA._id), email: userA.email });

  const htmlCourse = await fullstackApi.getHtmlCourse();
  const htmlLessons = htmlCourse.modules.flatMap((m) => m.lessons);
  const lesson1 = htmlLessons[0];
  const lesson2 = htmlLessons[1];
  assert.match(String(lesson1._id), /^[0-9a-fA-F]{24}$/);

  const userAInitial = await fullstackApi.getProgress('html');
  const lastProgressGet = recordedRequests.filter((r) => r.method === 'GET' && r.url.includes('/progress')).pop();
  assert.equal(lastProgressGet.timeout, 45000, 'Progress GET must use 45s cold-start timeout');
  assert.equal(userAInitial.source, 'server');
  assert.equal(userAInitial.completedCount, 0, 'Legacy progress must NOT auto-assign to User A');
  assert.deepEqual(userAInitial.completedLessonIds, []);

  // -------------------------------------------------------------------------
  // 3. Failure never shows completion; confirmed & pending stay strictly separated
  // -------------------------------------------------------------------------
  console.log('3. Testing failure handling & confirmed vs pending separation...');
  await assert.rejects(
    () => fullstackApi.completeLesson(String(lesson1._id), 'html', '<div>invalid</div>'),
    /requirements|invalid/i
  );

  // Valid code saved offline/transient timeout -> must queue as retryable pending without confirming
  forcedPostError = { code: 'ECONNABORTED', message: 'timeout of 45000ms exceeded' };
  await assert.rejects(
    () => fullstackApi.completeLesson(String(lesson1._id), 'html', validHtml1),
    /timeout/i
  );
  forcedPostError = null;

  const afterFailureProgress = await fullstackApi.getProgress('html');
  assert.equal(afterFailureProgress.completedCount, 0, 'Failed completion must not increment confirmed count');
  assert.equal(afterFailureProgress.percentage, 0);
  assert.deepEqual(afterFailureProgress.completedLessonIds, []);
  assert.deepEqual(afterFailureProgress.pendingLessonIds, [String(lesson1._id)]);
  assert.equal(afterFailureProgress.pendingCount, 1);

  const confirmedOnly = await getLocalCompletedLessons('html');
  assert.deepEqual(confirmedOnly, []);
  const pendingList = await getPendingCompletions('html');
  assert.equal(pendingList.length, 1);
  assert.equal(pendingList[0].retryable, true);

  // -------------------------------------------------------------------------
  // 4. Safe concurrent retry deduplication + cross-platform Web dedup
  // -------------------------------------------------------------------------
  console.log('4. Testing safe deduplicated retry & cross-platform Web sync...');
  recordedRequests.length = 0;
  const [r1, r2] = await Promise.all([
    fullstackApi.retryPendingCompletions('html'),
    fullstackApi.retryPendingCompletions('html'),
  ]);
  const retryPosts = recordedRequests.filter(
    (r) => r.method === 'POST' && r.url.includes('/complete-lesson') && r.body.lessonId === String(lesson1._id)
  );
  assert.equal(retryPosts.length, 1, 'Concurrent retryPendingCompletions must send only 1 POST per lesson');
  assert.equal(r1.syncedCount, 1);
  assert.equal(r2.syncedCount, 1);
  assert.equal(r1.remainingCount, 0);
  assert.equal(r1.progress.completedCount, 1);
  assert.equal(r1.progress.percentage, 4);

  // Simulate lesson2 failing offline on Mobile, then completed on Web -> retry clears pending without duplicate POST
  forcedPostError = { code: 'ECONNABORTED', message: 'Network offline' };
  await assert.rejects(() => fullstackApi.completeLesson(String(lesson2._id), 'html', validHtml2));
  forcedPostError = null;

  // Web completes lesson2 directly via Express API
  const webCompleteRes = await axios.post(
    `${currentBaseUrl}/fullstack/html/progress/complete-lesson`,
    { lessonId: String(lesson2._id), courseSlug: 'html', code: validHtml2 },
    { headers: { Authorization: `Bearer ${tokenA}` } }
  );
  assert.equal(webCompleteRes.data.data.completedCount, 2);

  recordedRequests.length = 0;
  const dedupRetry = await fullstackApi.retryPendingCompletions('html');
  const duplicatePosts = recordedRequests.filter((r) => r.method === 'POST' && r.url.includes('/complete-lesson'));
  assert.equal(duplicatePosts.length, 0, 'Retry must skip lessons already confirmed on server');
  assert.equal(dedupRetry.remainingCount, 0);
  assert.equal(dedupRetry.progress.completedCount, 2);
  assert.equal(dedupRetry.progress.percentage, 8);

  // -------------------------------------------------------------------------
  // 5. FullStack Roadmap courses (restapi, auth, capstone) & course cache
  // -------------------------------------------------------------------------
  console.log('5. Testing REST API, Auth, Capstone courses & canonical IDs...');
  const [restCourse, authCourse, capCourse] = await Promise.all([
    fullstackApi.getCourse('rest-api-architecture'),
    fullstackApi.getCourse('authentication-jwt-security'),
    fullstackApi.getCourse('fullstack-final-project'),
  ]);
  const restLesson = restCourse.modules.flatMap((m) => m.lessons || [])[0];
  const authLesson = authCourse.modules.flatMap((m) => m.lessons || [])[0];
  const capLesson = capCourse.modules.flatMap((m) => m.lessons || [])[0];

  await fullstackApi.completeLesson(String(restLesson._id), 'restapi');
  await fullstackApi.completeLesson(String(authLesson._id), 'auth');
  await fullstackApi.completeLesson(String(capLesson._id), 'capstone');

  const [restProg, authProg, capProg, fullstackSummary] = await Promise.all([
    fullstackApi.getProgress('rest-api-architecture'),
    fullstackApi.getProgress('authentication-jwt-security'),
    fullstackApi.getProgress('fullstack-final-project'),
    fullstackApi.getFullStackProgress(),
  ]);
  assert.equal(restProg.completedCount, 1);
  assert.equal(authProg.completedCount, 1);
  assert.equal(capProg.completedCount, 1);
  assert.ok(fullstackSummary.modules.some((m) => m.courseSlugs.includes('rest-api-architecture')));
  assert.ok(fullstackSummary.modules.some((m) => m.courseSlugs.includes('fullstack-final-project')));

  cacheCourseData('html', htmlCourse);
  const cachedHtml = await getCachedCourse('html');
  assert.ok(cachedHtml.modules.flatMap((m) => m.lessons).every((l) => l.completed === false));

  // -------------------------------------------------------------------------
  // 6. User B isolation on logout + login (offline & online)
  // -------------------------------------------------------------------------
  console.log('6. Testing strict User A -> User B account isolation...');
  await clearSession();
  await storage.saveToken(tokenB);
  await storage.saveUser({ _id: String(userB._id), email: userB.email });

  // Even offline immediately after login, User B must see 0 progress (no User A or legacy leakage)
  forcedGetError = { code: 'ERR_NETWORK', message: 'Offline' };
  const userBOffline = await fullstackApi.getProgress('html');
  assert.equal(userBOffline.completedCount, 0);
  assert.deepEqual(userBOffline.completedLessonIds, []);
  assert.equal(await getConfirmedProgressSnapshot('html'), null);
  forcedGetError = null;

  // Online, User B sees 0/25 (0%) while User A still has 2 in MongoDB
  const userBOnline = await fullstackApi.getProgress('html');
  assert.equal(userBOnline.completedCount, 0);
  assert.equal(userBOnline.percentage, 0);

  const userADb = await UserProgress.findOne({ user: userA._id, course: htmlCourse._id }).lean();
  assert.equal(userADb.completedLessons.length, 2);

  // -------------------------------------------------------------------------
  // 7. Screen-level contract assertions (HtmlLessonScreen, Roadmap, AI screens)
  // -------------------------------------------------------------------------
  console.log('7. Checking Mobile screen safety contracts...');
  const lessonScreenSrc = fs.readFileSync(path.join(mobileRoot, 'src/screens/fullstack/HtmlLessonScreen.tsx'), 'utf8');
  assert.ok(lessonScreenSrc.includes('if (isCompleted) {\n      navigateToSiblingLesson(sibling);\n      return;\n    }'));
  assert.ok(!lessonScreenSrc.includes("completeLesson(lessonResolvedId, activeTech, userCode || ''"), 'Must never submit empty userCode directly when advancing');
  assert.ok(lessonScreenSrc.includes('onPress={() => loadLesson(currentId || targetId)}'), 'Must offer Retry on lesson load failure');

  const contextScreenSrc = fs.readFileSync(path.join(mobileRoot, 'src/screens/context/ContextEngineeringScreen.tsx'), 'utf8');
  assert.ok(!contextScreenSrc.includes('useState<number[]>([1])'), 'Context screen must not default stage 1 as completed');
  assert.ok(contextScreenSrc.includes('@crackwithai_context_progress_${currentUserId}'), 'Context screen must scope progress by currentUserId');

  const autoScreenSrc = fs.readFileSync(path.join(mobileRoot, 'src/screens/automation/AIAutomationScreen.tsx'), 'utf8');
  assert.ok(!autoScreenSrc.includes('useState<number[]>([1])'), 'Automation screen must not default stage 1 as completed');
  assert.ok(autoScreenSrc.includes('@crackwithai_automation_progress_${currentUserId}'), 'Automation screen must scope progress by currentUserId');

  const promptScreenSrc = fs.readFileSync(path.join(mobileRoot, 'src/screens/prompt/PromptEngineeringScreen.tsx'), 'utf8');
  assert.ok(promptScreenSrc.includes('@crackwithai_prompt_progress_${currentUserId}'), 'Prompt screen must scope progress by currentUserId');

  const roadmapSrc = fs.readFileSync(path.join(mobileRoot, 'src/screens/fullstack/FullStackRoadmapScreen.tsx'), 'utf8');
  assert.ok(roadmapSrc.includes("fullstackApi.getProgress('rest-api-architecture')"));
  assert.ok(roadmapSrc.includes("fullstackApi.getProgress('authentication-jwt-security')"));
  assert.ok(roadmapSrc.includes("fullstackApi.getProgress('fullstack-final-project')"));
  assert.ok(roadmapSrc.includes('isRestoringSession'), 'FullStackRoadmapScreen must wait for session restoration');

  // -------------------------------------------------------------------------
  // 8. Phase 4 Mobile auth-readiness & logout/user-switch state isolation
  // -------------------------------------------------------------------------
  console.log('8. Checking Mobile Phase 4 auth-readiness & stale-state contracts...');
  const authContextSrc = fs.readFileSync(path.join(mobileRoot, 'src/store/AuthContext.tsx'), 'utf8');
  assert.ok(authContextSrc.includes('if (cachedToken && cachedUser?._id)'), 'AuthContext fast-path must verify cachedUser._id');

  const homeScreenSrc = fs.readFileSync(path.join(mobileRoot, 'src/screens/dashboard/HomeScreen.tsx'), 'utf8');
  assert.ok(homeScreenSrc.includes('if (!currentUid || isRestoringSession)'), 'HomeScreen must wait for authenticated user ID');
  assert.ok(homeScreenSrc.includes("rawName = user?.fullName || user?.name || 'Learner'"), 'HomeScreen must not hardcode Prakash fallback');
  assert.ok(homeScreenSrc.includes("'rest-api-architecture': ['restapi', 'rest-api']") && homeScreenSrc.includes("'fullstack-final-project': ['capstone', 'finalproject', 'final-project']"), 'HomeScreen courseProgressMap must map canonical slugs');

  const profileScreenSrc = fs.readFileSync(path.join(mobileRoot, 'src/screens/profile/ProfileScreen.tsx'), 'utf8');
  assert.ok(profileScreenSrc.includes('if (!currentUid || isRestoringSession)'), 'ProfileScreen must wait for authenticated user ID');
  assert.ok(!profileScreenSrc.includes("useState<string>(user?.fullName || user?.name || 'Prakash')"), 'ProfileScreen must not hardcode Prakash input default');
  assert.ok(!profileScreenSrc.includes('Math.max(60, totalCompletedLessons * 15)'), 'ProfileScreen must not fabricate 60 learning minutes when lessons are 0');

  const certScreenSrc = fs.readFileSync(path.join(mobileRoot, 'src/screens/certificates/CertificatesScreen.tsx'), 'utf8');
  assert.ok(certScreenSrc.includes('if (!currentUid || isRestoringSession)'), 'CertificatesScreen must wait for authenticated user ID');
  assert.ok(!certScreenSrc.includes("'Prakash'"), 'CertificatesScreen must not hardcode Prakash recipient name');

  console.log('PASS: mobile-progress-sync.test.js');
})()
  .catch((err) => {
    console.error('FAIL: mobile-progress-sync.test.js', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await server?.close();
    await mongoose.disconnect();
    await db?.stop();
  });
