# Deploy — manydokk บน Vercel (M7)

คู่มือนี้คือสิ่งที่ต้องทำเองในหน้าเว็บของแต่ละบริการ ตามลำดับ · โค้ดพร้อมแล้ว (`apps/web/vercel.json`, `apps/api/vercel.json`) · **ห้ามใส่ค่าจริงลงไฟล์ใน repo** (repo เป็น public) — ค่าทั้งหมดอยู่ใน Environment Variables ของ Vercel เท่านั้น

## ภาพรวม

```
เบราว์เซอร์ ──► web  (Vercel project "manydokk",     root apps/web, Next.js, region sin1)
                 │  /api/*  ──proxy (proxy.ts)──►  api  (Vercel project "manydokk-api", root apps/api,
                 │                                       NestJS เป็น Vercel Function, region sin1)
                 │                                         ├─► MongoDB Atlas  (bloom-builder-prod)
                 │                                         ├─► Vercel Blob    (รูป snapshot ช่อ)
                 │                                         ├─► Brevo          (อีเมล)
                 │                                         └─► Stripe         (PromptPay, test mode)
Stripe ──webhook──────────────────────────────────►  api  /webhooks/stripe      (ตรงเข้า api)
cron-job.org ──ทุก 5 นาที─────────────────────────►  api  /internal/expire-reservations
```

- **ทำไมต้อง proxy `/api`**: web (`manydokk.vercel.app`) กับ api (`manydokk-api.vercel.app`) เป็นคนละ site (`vercel.app` อยู่ใน Public Suffix List) ถ้าเบราว์เซอร์เรียก api ตรง cookie `bb_refresh` จะเป็น third-party cookie ซึ่ง Safari และ Chrome (โหมดกันติดตาม) บล็อก → login หายทุกครั้งที่รีโหลด · web จึงส่งต่อ `/api/*` ไป api (`apps/web/proxy.ts`) เบราว์เซอร์เห็นแค่โดเมนของ web → cookie เป็น first-party: `Secure; HttpOnly; SameSite=Lax; Path=/api/auth` (form จากเว็บอื่นส่ง cookie มาไม่ได้)
- **IP ของลูกค้า**: ทุก request ที่ผ่าน proxy มาถึง api จาก IP ของ Vercel · proxy ส่ง IP จริงใน `x-bb-client-ip` คู่กับ `x-bb-proxy-secret` (= `PROXY_SECRET` ที่ตั้งเหมือนกันทั้งสองโปรเจกต์) api เชื่อ header นี้เฉพาะเมื่อ secret ตรง → rate limit แยกต่อลูกค้า และคนที่เรียก api ตรงปลอม IP ไม่ได้
- **สต็อกที่จองหมดเวลา**: Vercel Hobby ไม่มี cron ทุกนาที → api ปล่อย order ที่เลยเวลาเองทุกครั้งก่อนอ่านสต็อกและใน transaction ของ checkout · cron-job.org เรียกทุก 5 นาทีเพื่อเก็บตกตอนไม่มีใครเข้าเว็บ และยกเลิก PaymentIntent ที่ค้าง
- api ไม่เปิด `/docs` ใน production และ **ไม่ยอมบูต** ถ้า env ไม่ครบ (บอกทุกตัวที่ขาดในข้อความเดียว — ดูใน Vercel → Logs)

---

## 0. เตรียม secret สุ่ม (ทำครั้งเดียว บนเครื่องตัวเอง)

ต้องใช้ 4 ค่า แต่ละค่าห้ามซ้ำกัน ห้ามเป็นค่า dev:

```bash
# ใช้ Node (มีอยู่แล้วในเครื่องที่รันโปรเจกต์นี้)
for name in JWT_ACCESS_SECRET JWT_REFRESH_SECRET CRON_SECRET PROXY_SECRET; do
  echo "$name=$(node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))")"
done

# หรือใช้ openssl
for name in JWT_ACCESS_SECRET JWT_REFRESH_SECRET CRON_SECRET PROXY_SECRET; do
  echo "$name=$(openssl rand -base64 48 | tr '+/' '-_' | tr -d '=\n')"
done
```

เก็บผลไว้ในตัวจัดการรหัสผ่าน (อย่าวางลงไฟล์ใน repo หรือแชต) · `PROXY_SECRET` ใช้ค่าเดียวกันทั้ง web และ api · ค่าอื่นใส่เฉพาะ api

---

## 1. MongoDB Atlas

- [ ] ใช้ cluster เดิม (ที่มี `bloom-builder-dev` / `-test`) — database `bloom-builder-prod` จะถูกสร้างเองตอน seed · ถ้าสร้าง cluster ใหม่ เลือก AWS **Singapore (ap-southeast-1)** ให้ใกล้ Vercel region `sin1`
- [ ] **Database Access** → Add New Database User: user ใหม่สำหรับ production (เช่น `manydokk-prod`), รหัสผ่านสุ่มยาว, สิทธิ์ **Specific Privileges → readWrite @ `bloom-builder-prod`** (ไม่ให้แตะ dev/test)
- [ ] **Network Access** → Add IP Address → `0.0.0.0/0` (Allow access from anywhere) — Vercel Hobby ไม่มี IP คงที่ ความปลอดภัยจึงอยู่ที่รหัสผ่านของ user ข้างบน
- [ ] **Connect → Drivers** คัดลอก connection string แล้วใส่ชื่อ database ก่อน `?`:
      `mongodb+srv://manydokk-prod:<password>@<cluster>.mongodb.net/bloom-builder-prod?retryWrites=true&w=majority` → นี่คือ `MONGODB_URI` ของ api (api ปฏิเสธ URI ที่ชื่อ database ไม่ลงท้าย `-prod`)
- [ ] ใส่ catalog (ดอก ล็อต กระดาษ โบว์ เขตส่ง — **ไม่สร้างบัญชีใด ๆ ไม่มี order ตัวอย่าง**) จากเครื่องตัวเอง:

```bash
# URI ใน shell ชนะค่าใน apps/api/.env · ใส่ช่องว่างนำหน้าคำสั่งเพื่อไม่ให้ลง history (bash: HISTCONTROL=ignorespace)
 MONGODB_URI='mongodb+srv://manydokk-prod:<password>@<cluster>.mongodb.net/bloom-builder-prod?retryWrites=true&w=majority' \
   pnpm --filter api seed:prod -- --confirm-production
```

ปฏิเสธถ้าชื่อ database ไม่ลงท้าย `-prod` หรือลืม `--confirm-production` · รันซ้ำได้ (ไม่เพิ่มซ้ำ ไม่ทับที่แก้ในหลังร้าน) · ล็อตของ seed หมดอายุใน 7 วันนับจากวันที่รัน → หลังจากนั้นเพิ่มล็อตในหลังร้าน (`restock` ไม่รันบน production)

## 2. Brevo (อีเมล)

- [ ] สมัคร/เข้า Brevo (แผนฟรี 300 ฉบับ/วัน)
- [ ] **Senders, domains & dedicated IPs → Senders** → เพิ่มและยืนยันอีเมลผู้ส่ง (Gmail ได้) → `EMAIL_FROM`
- [ ] **SMTP & API → API keys** → Generate a new API key (ขึ้นต้น `xkeysib-`) → `BREVO_API_KEY` · คนละ key กับที่ใช้ตอน dev ก็ได้ (แยกกันลบทิ้งได้)

## 3. Stripe (test mode) — ส่วนแรก

- [ ] Dashboard (สลับเป็น **Test mode**) → Developers → API keys:
  - Secret key `sk_test_…` → `STRIPE_SECRET_KEY` (api)
  - Publishable key `pk_test_…` → `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` (web)
- [ ] ตรวจว่าเปิด PromptPay ใน Settings → Payment methods (ต้องเป็นบัญชีประเทศไทย สกุล THB)
- webhook ทำหลัง deploy api (ข้อ 6) เพราะต้องใช้ URL ของ api

## 4. Vercel — โปรเจกต์ api

- [ ] Vercel → Add New → Project → Import repo `WithawatP/bloom-builder`
- [ ] Project Name: `manydokk-api` (URL จะเป็น `https://manydokk-api.vercel.app` — ถ้าชื่อถูกใช้แล้ว ใช้ URL ที่ Vercel ให้แทนในทุกขั้นถัดไป)
- [ ] **Root Directory: `apps/api`** · Framework Preset: Other (ค่าอื่นมาจาก `apps/api/vercel.json`: install `pnpm install --frozen-lockfile`, build `turbo run build --filter=api`, function `api/index.mjs`, region `sin1`)
- [ ] Settings → General → "Include files outside the root directory in the Build Step" = **Enabled** (ค่าเริ่มต้น — build ต้องใช้ `packages/shared`)
- [ ] Settings → General → Node.js Version: **22.x** หรือใหม่กว่า
- [ ] ใส่ Environment Variables (ตารางด้านล่าง, Environment = Production) — `BLOB_READ_WRITE_TOKEN` ได้จากข้อ 5 · `WEB_ORIGIN` ยังไม่รู้ URL ของ web ให้ใส่ `https://manydokk.vercel.app` ไว้ก่อน (แก้ทีหลังได้) · `STRIPE_WEBHOOK_SECRET` ยังไม่มี → ใส่หลังข้อ 6 (ก่อนหน้านั้น api จะบูตไม่ขึ้นเพราะ `PAYMENT_PROVIDER=stripe` ต้องใช้ทั้งสอง key — ให้ทำข้อ 4–6 ต่อกันแล้ว Redeploy)
- [ ] Deploy → เปิด `https://manydokk-api.vercel.app/health` ต้องได้ `200` · ถ้าได้ 500 ให้ดู Logs: ข้อความ `Invalid environment:` บอกทุกตัวที่ขาด

## 5. Vercel Blob (รูป snapshot)

- [ ] โปรเจกต์ `manydokk-api` → Storage → Create Database → **Blob** → ตั้งชื่อ (เช่น `manydokk-snapshots`) · Access: **Public** · region ใกล้ sin1 ถ้าเลือกได้
- [ ] Connect to Project → `manydokk-api`, Environment: Production → Vercel ใส่ `BLOB_READ_WRITE_TOKEN` ให้เอง
- Hobby: advanced operations 2,000 ครั้ง/เดือน — api ใช้ 1 ครั้งต่อ checkout (ลบตอนหมดเวลาไม่นับ)

## 6. Stripe — webhook

- [ ] Developers → Webhooks → Add endpoint (Test mode):
  - Endpoint URL: `https://manydokk-api.vercel.app/webhooks/stripe` (ตรงเข้า api ไม่ผ่าน web)
  - Events: `payment_intent.succeeded`, `payment_intent.payment_failed`, `payment_intent.canceled`
- [ ] เปิด endpoint ที่สร้าง → Signing secret `whsec_…` → `STRIPE_WEBHOOK_SECRET` ของ api → **Redeploy** api
- [ ] ทดสอบ: Send test webhook → `payment_intent.succeeded` → ต้องได้ 200 (`result: noop` เพราะไม่มี order นั้น) · ได้ 400 = signature ไม่ผ่าน → ตรวจ `STRIPE_WEBHOOK_SECRET` และ `NODEJS_HELPERS=0`

## 7. Vercel — โปรเจกต์ web

- [ ] Add New → Project → Import repo เดิมอีกครั้ง → Project Name: `manydokk`
- [ ] **Root Directory: `apps/web`** · Framework Preset: Next.js (build `turbo run build --filter=web` และ region `sin1` มาจาก `apps/web/vercel.json`)
- [ ] "Include files outside the root directory" = Enabled · Node.js 22.x ขึ้นไป
- [ ] ใส่ Environment Variables (ตารางด้านล่าง) — `NEXT_PUBLIC_API_URL=/api`, `API_ORIGIN` = URL ของ api, `PROXY_SECRET` = ค่าเดียวกับ api
- [ ] Deploy → เปิด `https://manydokk.vercel.app/api/health` ต้องได้ `200` (ผ่าน proxy) และ `https://manydokk.vercel.app/th` ต้องเห็นหน้าแรก
- [ ] ถ้า URL จริงของ web ไม่ใช่ `https://manydokk.vercel.app` → แก้ `WEB_ORIGIN` ของ api ให้ตรง → Redeploy api (ลิงก์ในอีเมลใช้ค่านี้)
- `NEXT_PUBLIC_*` ถูกฝังตอน build: แก้ค่าแล้วต้อง **Redeploy** web

## 8. cron-job.org (ปล่อยสต็อกที่จองหมดเวลา)

- [ ] สมัคร cron-job.org → Create cronjob
  - URL: `https://manydokk-api.vercel.app/internal/expire-reservations`
  - Schedule: Every 5 minutes
  - Advanced → Request method: **POST** · Headers: `Authorization` = `Bearer <CRON_SECRET>`
  - Notifications: เปิดแจ้งเตือนเมื่อ job ล้มเหลว
- [ ] Test run → ต้องได้ `200` และ body แบบ `{"expired":0,"paid":0,"skipped":0,"providerCancels":{…}}` · `401` = secret ไม่ตรง · `404` = api ไม่มี `CRON_SECRET`

## 9. เจ้าของร้าน (admin คนแรก)

- [ ] เปิดเว็บ → สมัครสมาชิกด้วยอีเมลเดียวกับ `OWNER_EMAIL` → เปิดลิงก์ยืนยันในอีเมล (ดูโฟลเดอร์ spam ด้วย) → บัญชีนี้เป็น admin ถาวรทันที
- seed production ไม่สร้างบัญชีใด ๆ — admin คนอื่นเชิญจาก `/admin/team`

## 10. ตรวจหลัง deploy

- [ ] `/api/health` ผ่าน web = 200 · `https://manydokk-api.vercel.app/docs` = 404
- [ ] login แล้วรีโหลดหน้า (และปิดเปิดแท็บ) ยังอยู่ในระบบ — DevTools → Application → Cookies: `bb_refresh` อยู่ใต้โดเมนของ **web**, Path `/api/auth`, Secure, HttpOnly, SameSite Lax · ลองบน Safari/iPhone ด้วย
- [ ] สร้างช่อ → checkout → QR PromptPay (test) → Authorize → หน้า order เป็น "สั่งซื้อสำเร็จ" · Stripe → Webhooks → event ล่าสุดได้ 200 · หลังร้านเห็นรูป snapshot (URL `*.public.blob.vercel-storage.com`)
- [ ] checkout แล้วไม่จ่าย รอเกิน 15 นาที → ดอกกลับมาในหน้า builder ทันทีที่มีคนเปิดหน้า (lazy release) · cron-job.org history เป็น 200 ทุกรอบ
- [ ] ลืมรหัสผ่าน → ได้อีเมลจาก Brevo และลิงก์ชี้ไปที่ URL ของ web

### ปัญหาที่พบบ่อย

| อาการ                                              | สาเหตุ / วิธีแก้                                                                                                                                         |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| api ตอบ 500 ทุก path, Logs มี `Invalid environment:` | env ไม่ครบ/ผิดรูปแบบ — ข้อความบอกทุกตัว แก้แล้ว Redeploy                                                                                                     |
| webhook ได้ 400 `WEBHOOK_SIGNATURE_INVALID`         | `STRIPE_WEBHOOK_SECRET` ไม่ตรง endpoint หรือไม่ได้ตั้ง `NODEJS_HELPERS=0`                                                                                  |
| login ได้แต่รีโหลดแล้วหลุด                              | web ไม่ได้ตั้ง `NEXT_PUBLIC_API_URL=/api` (เรียก api ตรง = third-party cookie) หรือ api ไม่มี `WEB_PROXY_PATH=/api` · แก้ `NEXT_PUBLIC_*` แล้วต้อง Redeploy web |
| `/api/...` บน web ได้ 404 ทุกอัน                      | web ไม่มี `API_ORIGIN`                                                                                                                                 |
| login/สมัครโดน 429 ทั้งที่เพิ่งเริ่ม                        | `PROXY_SECRET` ของ web กับ api ไม่ตรงกัน → ทุกคนใช้ IP ของ Vercel ร่วมกัน                                                                                   |
| api ช้า/timeout ตอนต่อ database                      | Atlas Network Access ไม่มี `0.0.0.0/0` หรือ user ไม่มีสิทธิ์ `bloom-builder-prod`                                                                            |

---

## Environment Variables

ชื่อและคำอธิบายเท่านั้น — ค่าจริงอยู่ใน Vercel · ตัวอย่างรูปแบบใน `apps/api/.env.example`, `apps/web/.env.example`

### โปรเจกต์ api (`manydokk-api`, root `apps/api`)

| ชื่อ                             | บังคับ  | คำอธิบาย                                                                                                      |
| ------------------------------ | ----- | ------------------------------------------------------------------------------------------------------------ |
| `NODE_ENV`                     | ✅    | `production`                                                                                                 |
| `NODEJS_HELPERS`               | ✅    | `0` — ปิด helper ของ Vercel ที่อ่าน body ก่อน Express (ไม่งั้น webhook Stripe เสีย raw body) · api ไม่บูตถ้าขาดบน Vercel |
| `ENABLE_EXPERIMENTAL_COREPACK` | แนะนำ | `1` — ให้ Vercel ใช้ pnpm เวอร์ชันตาม `packageManager` ใน `package.json`                                         |
| `MONGODB_URI`                  | ✅    | connection string ของ Atlas ที่ชื่อ database ลงท้าย `-prod` (ข้อ 1)                                                |
| `JWT_ACCESS_SECRET`            | ✅    | secret สุ่ม ≥ 32 ตัว (ข้อ 0) สำหรับ access token                                                                  |
| `JWT_REFRESH_SECRET`           | ✅    | secret สุ่ม ≥ 32 ตัว สำหรับ refresh token (ห้ามซ้ำค่าอื่น)                                                            |
| `JWT_ACCESS_TTL_SECONDS`       | –     | อายุ access token (วินาที, ค่าเริ่มต้น 900)                                                                         |
| `REFRESH_TOKEN_TTL_DAYS`       | –     | อายุ session (วัน, ค่าเริ่มต้น 30)                                                                                 |
| `WEB_ORIGIN`                   | ✅    | URL ของ web แบบ `https://…` (CORS + ลิงก์ในอีเมล) หลายค่าคั่นด้วย `,`                                               |
| `WEB_PROXY_PATH`               | ✅    | `/api` — path ที่ web proxy api → cookie `bb_refresh` เป็น first-party ที่ `/api/auth`                            |
| `PROXY_SECRET`                 | ✅    | secret สุ่ม ≥ 32 ตัว **ค่าเดียวกับของ web** — ใช้เชื่อ IP ลูกค้าที่ proxy ส่งมา (rate limit)                               |
| `CRON_SECRET`                  | ✅    | secret สุ่ม ≥ 32 ตัว — cron-job.org ส่งเป็น `Authorization: Bearer …`                                             |
| `PAYMENT_PROVIDER`             | ✅    | `stripe` (production ปฏิเสธ `mock`)                                                                           |
| `STRIPE_SECRET_KEY`            | ✅    | `sk_test_…` (ข้อ 3)                                                                                           |
| `STRIPE_WEBHOOK_SECRET`        | ✅    | `whsec_…` ของ endpoint บน api (ข้อ 6)                                                                         |
| `BLOB_READ_WRITE_TOKEN`        | ✅    | ใส่ให้อัตโนมัติเมื่อ connect Blob store (ข้อ 5) — production ไม่เขียนรูปลงดิสก์                                           |
| `BREVO_API_KEY`                | ✅    | API key ของ Brevo (`xkeysib-…`, ข้อ 2)                                                                        |
| `EMAIL_FROM`                   | ✅    | อีเมลผู้ส่งที่ยืนยันใน Brevo                                                                                         |
| `OWNER_EMAIL`                  | ✅    | อีเมลเจ้าของร้าน — บัญชีนี้เป็น admin ถาวร (ข้อ 9)                                                                    |
| `RATE_LIMITS`                  | –     | ไม่ต้องตั้ง (ค่าเริ่มต้น `on`; production ปฏิเสธ `off`)                                                               |

ไม่ต้องตั้ง: `PORT`, `SNAPSHOT_DIR` (ใช้แค่ตอน dev), `SEED_*` (seed production ไม่ใช้), `VERCEL` (Vercel ตั้งเอง)

### โปรเจกต์ web (`manydokk`, root `apps/web`)

| ชื่อ                                   | บังคับ  | คำอธิบาย                                                                         |
| ------------------------------------ | ----- | ------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_API_URL`                | ✅    | `/api` — เบราว์เซอร์เรียก api ผ่าน web เท่านั้น (ฝังตอน build)                          |
| `API_ORIGIN`                         | ✅    | URL ของโปรเจกต์ api เช่น `https://manydokk-api.vercel.app` (proxy อ่านตอน runtime) |
| `PROXY_SECRET`                       | ✅    | ค่าเดียวกับ `PROXY_SECRET` ของ api                                                 |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | ✅    | `pk_test_…` (ข้อ 3, ฝังตอน build)                                                 |
| `ENABLE_EXPERIMENTAL_COREPACK`       | แนะนำ | `1` — pnpm ตาม `packageManager`                                                 |

---

## สำหรับนักพัฒนา: ตรวจบนเครื่องก่อน deploy

- build แบบ production ทั้งสองแอป: `pnpm build` (turbo: shared → web `next build` + api `nest build`)
- `vercel build` บน Windows ล้มด้วย `EPERM: operation not permitted, symlink` (Vercel CLI สร้าง symlink ใน cache ของ builder ซึ่ง Windows ไม่อนุญาตถ้าไม่เปิด Developer Mode) — ใช้บน macOS/Linux หรือ WSL ได้: `vercel link` แล้ว `vercel build --prod` ในแต่ละโปรเจกต์
- function ของ api คือ `apps/api/api/index.mjs` → `dist/serverless/index.mjs` (ES module: `@nestjs/*` v12 เป็น ESM อย่างเดียว และ runtime ของ Vercel ไม่ยอม `require()` ESM — `pnpm build` สร้างด้วย `scripts/build-serverless.mjs`, ตรวจด้วย `pnpm --filter api smoke:serverless`; Nest app สร้างครั้งแรกแล้วเก็บไว้ใน instance; connection Atlas ใช้ซ้ำข้าม invocation, pool ≤ 10)
