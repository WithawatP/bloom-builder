# Deploy — manydokk บน Vercel (M7)

คู่มือนี้คือสิ่งที่ต้องทำเองในหน้าเว็บของแต่ละบริการ **เรียงตามลำดับที่ทำได้จริง** (แต่ละข้อใช้ของจากข้อก่อนหน้า) · โค้ดพร้อมแล้ว (`apps/web/vercel.json`, `apps/api/vercel.json`) · **ห้ามใส่ค่าจริงลงไฟล์ใน repo** (repo เป็น public) — ค่าทั้งหมดอยู่ใน Environment Variables ของ Vercel เท่านั้น

| #   | ขั้นตอน                     | ได้อะไรไปใช้ต่อ                                                          |
| --- | ------------------------- | --------------------------------------------------------------------- |
| 0   | เตรียม secret สุ่ม           | `JWT_ACCESS_SECRET` `JWT_REFRESH_SECRET` `CRON_SECRET` `PROXY_SECRET` |
| 1   | MongoDB Atlas + seed      | `MONGODB_URI`, catalog ใน `bloom-builder-prod`                        |
| 2   | Brevo                     | `BREVO_API_KEY` `EMAIL_FROM`                                          |
| 3   | Stripe keys               | `STRIPE_SECRET_KEY`                                                   |
| 4   | สร้างโปรเจกต์ api บน Vercel | URL ของ api (`https://manydokk-api.vercel.app`)                       |
| 5   | Vercel Blob               | `BLOB_READ_WRITE_TOKEN` (Vercel ใส่ให้)                                 |
| 6   | ใส่ env ของ api            | —                                                                     |
| 7   | Stripe webhook            | `STRIPE_WEBHOOK_SECRET`                                               |
| 8   | deploy api (Production)   | `/health` = 200                                                       |
| 9   | โปรเจกต์ web               | URL ของ web                                                           |
| 10  | cron-job.org              | ปล่อยสต็อกที่จองหมดเวลา                                                   |
| 11  | เจ้าของร้าน (admin คนแรก)   | บัญชี `OWNER_EMAIL`                                                     |
| 12  | smoke test                | —                                                                     |

> **ก่อน merge เข้า `main`**: โค้ด M7 (`vercel.json`, function ของ api, proxy `/api`) อยู่บน branch `feat/m7-deploy` เท่านั้น ส่วน Production Branch ของ Vercel คือ `main` → deploy อัตโนมัติจาก `main` ใช้ไม่ได้ · **ทั้งสองโปรเจกต์ต้อง Redeploy → Production จาก branch `feat/m7-deploy` เอง** (วิธีใน [Deploy จาก branch](#deploy-production-จาก-branch-featm7-deploy-ก่อน-merge)) ทุกครั้งที่ push แก้ใน branch นี้แล้วอยากให้ production เปลี่ยน · หลัง merge แล้ว push เข้า `main` = deploy production อัตโนมัติ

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

## 1. MongoDB Atlas + seed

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

## 3. Stripe keys (test mode)

- [ ] Dashboard (สลับเป็น **Test mode** / sandbox) → **Developers → API keys**:
  - Secret key `sk_test_…` → `STRIPE_SECRET_KEY` (api) — `sk_test_` = โหมดทดสอบ: หน้า order แสดง QR ที่เว็บสร้างจากหน้าทดสอบของ Stripe + ปุ่ม "จำลองการสแกน" · `sk_live_` = QR พร้อมเพย์จริงของ Stripe (M7.1)
  - (M7.1) web ไม่ใช้ publishable key แล้ว (ไม่โหลด Stripe.js) — ถ้าเคยตั้ง `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` ในโปรเจกต์ web ลบทิ้งได้
- [ ] ตรวจว่าเปิด PromptPay ใน **Settings → Payment methods** (ต้องเป็นบัญชีประเทศไทย สกุล THB)
- webhook ทำในข้อ 7 (ใช้ URL ของ api จากข้อ 4)

## 4. Vercel — สร้างโปรเจกต์ api

- [ ] Vercel → **Add New… → Project** → Import repo `WithawatP/bloom-builder`
- [ ] Project Name: `manydokk-api` (URL จะเป็น `https://manydokk-api.vercel.app` — ถ้าชื่อถูกใช้แล้ว ใช้ URL ที่ Vercel ให้แทนในทุกขั้นถัดไป)
- [ ] Root Directory: **`apps/api`** · Framework Preset: **Other** · ไม่ต้องใส่ env ตอนนี้ → Deploy
- Vercel จะ deploy จาก `main` ทันที — **ล้มหรือใช้ไม่ได้เป็นเรื่องปกติ** (`main` ยังไม่มีโค้ด M7) ไม่ต้องแก้ ทำข้อถัดไปต่อ
- [ ] **Settings → Build and Deployment**:
  - Framework Settings: Install / Build Command / Output Directory **ปิด Override ทั้งหมด** — ค่ามาจาก `apps/api/vercel.json` (install `MONGOMS_DISABLE_POSTINSTALL=1 pnpm install --frozen-lockfile`, build `check-platform-env` + `turbo run build --filter=api`, function `api/index.mjs`, region `sin1`)
  - Root Directory: `apps/api` · "Include files outside the root directory in the Build Step" = **Enabled** (ค่าเริ่มต้น — build ต้องใช้ `packages/shared`)
  - Node.js Version: **22.x** หรือใหม่กว่า
- `MONGOMS_DISABLE_POSTINSTALL=1` อยู่ใน install command แล้ว (ไม่ดาวน์โหลด MongoDB 122 MB ของเทสต์) — **ไม่ต้องตั้งเป็น env ใน Vercel**

## 5. Vercel Blob (รูป snapshot)

- [ ] โปรเจกต์ `manydokk-api` → **Storage** → Create Database → **Blob** → ตั้งชื่อ (เช่น `manydokk-snapshots`) · region ใกล้ sin1 ถ้าเลือกได้
- [ ] **Access ต้องเป็น Public และเปลี่ยนทีหลังไม่ได้** — store แบบ Private ใช้ไม่ได้ (เบราว์เซอร์ลูกค้าโหลดรูปช่อไม่ได้ และ api อัปโหลดแบบ public ไม่ได้) · ถ้าสร้างเป็น Private ไปแล้ว: สร้าง store ใหม่แบบ **Public** → Connect กับ `manydokk-api` (แทน `BLOB_READ_WRITE_TOKEN` เดิม) → Disconnect store เก่า → Redeploy
- อาการของ store ที่ไม่ใช่ Public: checkout ตอบ `503 SNAPSHOT_STORAGE_UNAVAILABLE` (หน้าเว็บบอกให้ลองใหม่ ยังไม่จองดอก/ไม่ตัดเงิน) และ log ของ api มี `snapshot not stored: … The Vercel Blob store must have Access: Public …`
- [ ] Connect to Project → `manydokk-api`, Environment: **Production** → Vercel ใส่ `BLOB_READ_WRITE_TOKEN` (และ `BLOB_STORE_ID`, `BLOB_WEBHOOK_PUBLIC_KEY` ซึ่งแอปไม่ได้ใช้ ปล่อยไว้ได้) ให้เอง
- Hobby: advanced operations 2,000 ครั้ง/เดือน — api ใช้ 1 ครั้งต่อ checkout (ลบตอนหมดเวลาไม่นับ)

## 6. ใส่ env ของ api

- [ ] `manydokk-api` → **Settings → Environment Variables** → ใส่ทุกแถวใน[ตาราง api](#โปรเจกต์-api-manydokk-api-root-appsapi) · Environment: **Production** · แถว Type = **Secret** เปิด **Sensitive** (อ่านค่ากลับไม่ได้อีก)
  - `WEB_ORIGIN`: ยังไม่มี web → ใส่ `https://manydokk.vercel.app` ไว้ก่อน (แก้ในข้อ 9 ถ้า URL จริงต่างไป)
  - `STRIPE_WEBHOOK_SECRET`: ใส่ในข้อ 7 — **ยังไม่ต้อง deploy** (ถ้า deploy ตอนนี้ api จะบูตไม่ขึ้น เพราะ `PAYMENT_PROVIDER=stripe` ต้องใช้ทั้งสอง key)

## 7. Stripe — webhook

- [ ] Dashboard (Test mode) → **Developers → Workbench → Webhooks** → **Add destination** (Event destinations):
  - Events from: **Your account** · เลือก events: `payment_intent.succeeded`, `payment_intent.payment_failed`, `payment_intent.canceled` → Continue
  - Destination type: **Webhook endpoint** → Endpoint URL: `https://manydokk-api.vercel.app/webhooks/stripe` (ตรงเข้า api ไม่ผ่าน web) → Create destination
- [ ] เปิด destination ที่สร้าง → **Signing secret** (Reveal) `whsec_…` → ใส่เป็น `STRIPE_WEBHOOK_SECRET` ของ api (Sensitive)
- ทดสอบหลัง api ขึ้นแล้ว (ข้อ 8)

## 8. Deploy api (Production จาก `feat/m7-deploy`)

- [ ] ทำตาม [Deploy production จาก branch](#deploy-production-จาก-branch-featm7-deploy-ก่อน-merge) กับโปรเจกต์ `manydokk-api`
- [ ] Build log ต้อง **ไม่มี** `Warning - … missing from "turbo.json"` / `not declared for api#build` (ถ้ามี ดู[ข้อสำหรับนักพัฒนา](#turbojson-กับ-env)) และไม่มีบรรทัดดาวน์โหลด MongoDB ตอน install
- [ ] เปิด `https://manydokk-api.vercel.app/health` ต้องได้ `200` · ได้ 500 → **Logs**: ข้อความ `Invalid environment:` บอกทุกตัวที่ขาด
- [ ] ทดสอบ webhook ด้วย Stripe CLI (ปุ่ม "Send test webhook" ไม่มีใน Event destinations แล้ว):

```bash
stripe login                                  # ครั้งแรก: เลือกบัญชี/sandbox เดียวกับข้อ 3
stripe trigger payment_intent.succeeded       # สร้าง PaymentIntent ทดสอบ → Stripe ส่ง event ไปทุก destination
```

ดูผลที่ Workbench → Webhooks → destination → **Event deliveries**: `payment_intent.succeeded` ต้องได้ **200** (body `result: noop` เพราะไม่มี order นั้น) · 400 = signature ไม่ผ่าน → ตรวจ `STRIPE_WEBHOOK_SECRET` (ต้องเป็นของ destination นี้) และ `NODEJS_HELPERS=0` แล้ว Redeploy

## 9. Vercel — โปรเจกต์ web

- [ ] **Add New… → Project** → Import repo เดิมอีกครั้ง → Project Name: `manydokk` · Root Directory: **`apps/web`** · Framework Preset: **Next.js** → Deploy (deploy แรกจาก `main` ล้มได้ ไม่เป็นไร)
- [ ] **Settings → Build and Deployment**: ปิด Override ของ Install/Build Command (มาจาก `apps/web/vercel.json`: install เหมือน api, build `turbo run build --filter=web`, region `sin1`) · "Include files outside the root directory" = Enabled · Node.js 22.x ขึ้นไป
- [ ] **Settings → Environment Variables** → ทุกแถวใน[ตาราง web](#โปรเจกต์-web-manydokk-root-appsweb) (Production): `NEXT_PUBLIC_API_URL=/api`, `API_ORIGIN` = URL ของ api, `PROXY_SECRET` = ค่าเดียวกับ api
- [ ] [Deploy production จาก branch](#deploy-production-จาก-branch-featm7-deploy-ก่อน-merge) กับโปรเจกต์ `manydokk` · build log ไม่มี warning เรื่อง env
- [ ] เปิด `https://manydokk.vercel.app/api/health` ต้องได้ `200` (ผ่าน proxy) และ `https://manydokk.vercel.app/th` ต้องเห็นหน้าแรก
- [ ] ถ้า URL จริงของ web ไม่ใช่ `https://manydokk.vercel.app` → แก้ `WEB_ORIGIN` ของ api ให้ตรง → Redeploy api (ลิงก์ในอีเมลใช้ค่านี้)
- `NEXT_PUBLIC_*` ถูกฝังตอน build: แก้ค่าแล้วต้อง **Redeploy** web · `API_ORIGIN` / `PROXY_SECRET` อ่านตอน runtime (แก้แล้ว Redeploy เพื่อให้ function ได้ค่าใหม่)

## 10. cron-job.org (ปล่อยสต็อกที่จองหมดเวลา)

- [ ] สมัคร cron-job.org → Create cronjob
  - URL: `https://manydokk-api.vercel.app/internal/expire-reservations`
  - Schedule: Every 5 minutes
  - Advanced → Request method: **POST** · Headers: `Authorization` = `Bearer <CRON_SECRET>`
  - Notifications: เปิดแจ้งเตือนเมื่อ job ล้มเหลว
- [ ] Test run → ต้องได้ `200` และ body แบบ `{"expired":0,"paid":0,"skipped":0,"providerCancels":{…}}` · `401` = secret ไม่ตรง · `404` = api ไม่มี `CRON_SECRET`

## 11. เจ้าของร้าน (admin คนแรก)

- [ ] เปิดเว็บ → สมัครสมาชิกด้วยอีเมลเดียวกับ `OWNER_EMAIL` → เปิดลิงก์ยืนยันในอีเมล (ดูโฟลเดอร์ spam ด้วย) → บัญชีนี้เป็น admin ถาวรทันที
- seed production ไม่สร้างบัญชีใด ๆ — admin คนอื่นเชิญจาก `/admin/team`

## 12. Smoke test

- [ ] `/api/health` ผ่าน web = 200 · `https://manydokk-api.vercel.app/docs` = 404
- [ ] login แล้วรีโหลดหน้า (และปิดเปิดแท็บ) ยังอยู่ในระบบ — DevTools → Application → Cookies: `bb_refresh` อยู่ใต้โดเมนของ **web**, Path `/api/auth`, Secure, HttpOnly, SameSite Lax · ลองบน Safari/iPhone ด้วย
- [ ] สร้างช่อ → checkout → QR PromptPay (test) → Authorize → หน้า order เป็น "สั่งซื้อสำเร็จ" · Workbench → Webhooks → Event deliveries ล่าสุดได้ 200 · หลังร้านเห็นรูป snapshot (URL `*.public.blob.vercel-storage.com`)
- [ ] checkout แล้วไม่จ่าย รอเกิน 15 นาที → ดอกกลับมาในหน้า builder ทันทีที่มีคนเปิดหน้า (lazy release) · cron-job.org history เป็น 200 ทุกรอบ
- [ ] ลืมรหัสผ่าน → ได้อีเมลจาก Brevo และลิงก์ชี้ไปที่ URL ของ web

### ปัญหาที่พบบ่อย

| อาการ                                              | สาเหตุ / วิธีแก้                                                                                                                                         |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| deploy อัตโนมัติจาก `main` ล้ม (ก่อน merge)             | ปกติ — `main` ยังไม่มีโค้ด M7 · deploy production จาก `feat/m7-deploy` แทน                                                                                |
| api ตอบ 500 ทุก path, Logs มี `Invalid environment:` | env ไม่ครบ/ผิดรูปแบบ — ข้อความบอกทุกตัว แก้แล้ว Redeploy                                                                                                     |
| webhook ได้ 400 `WEBHOOK_SIGNATURE_INVALID`         | `STRIPE_WEBHOOK_SECRET` ไม่ตรง destination หรือไม่ได้ตั้ง `NODEJS_HELPERS=0`                                                                               |
| login ได้แต่รีโหลดแล้วหลุด                              | web ไม่ได้ตั้ง `NEXT_PUBLIC_API_URL=/api` (เรียก api ตรง = third-party cookie) หรือ api ไม่มี `WEB_PROXY_PATH=/api` · แก้ `NEXT_PUBLIC_*` แล้วต้อง Redeploy web |
| `/api/...` บน web ได้ 404 ทุกอัน                      | web ไม่มี `API_ORIGIN`                                                                                                                                 |
| login/สมัครโดน 429 ทั้งที่เพิ่งเริ่ม                        | `PROXY_SECRET` ของ web กับ api ไม่ตรงกัน → ทุกคนใช้ IP ของ Vercel ร่วมกัน                                                                                   |
| api ช้า/timeout ตอนต่อ database                      | Atlas Network Access ไม่มี `0.0.0.0/0` หรือ user ไม่มีสิทธิ์ `bloom-builder-prod`                                                                            |
| build log มี `not declared for <app>#build`         | ตั้งตัวแปรใหม่ใน Vercel ที่ turbo.json ยังไม่รู้จัก — ดู [turbo.json กับ env](#turbojson-กับ-env)                                                                  |

---

## Deploy production จาก branch `feat/m7-deploy` (ก่อน merge)

Production Branch ของทั้งสองโปรเจกต์ยังเป็น `main` (ไม่ต้องเปลี่ยน) · push เข้า `feat/m7-deploy` สร้างได้แค่ **Preview** deployment ซึ่งไม่มี env (เราใส่ env เฉพาะ Production) จึงต้องสั่ง build ใหม่เป็น Production เอง ทำทีละโปรเจกต์ (api ก่อน แล้ว web):

1. โปรเจกต์ → **Deployments** → หา deployment ล่าสุดของ branch `feat/m7-deploy` (ดูชื่อ branch และ commit ใต้แต่ละแถว)
   - ถ้ายังไม่มี (เช่นเพิ่งสร้างโปรเจกต์): มุมขวาบน **⋯ → Create Deployment** → ใส่ `feat/m7-deploy` → Create แล้วรอให้ขึ้นในรายการ
2. ที่แถวนั้น **⋯ → Redeploy** → Environment: **Production** → Redeploy (ถ้าเมนูเป็น **Promote to Production** ให้ใช้อันนั้น — build ใหม่ด้วย env ของ Production เหมือนกัน) · ไม่ต้องติ๊ก "Use existing Build Cache" ครั้งแรก
3. รอ build เสร็จ → แถวใหม่ต้องมีป้าย **Production** และ commit ตรงกับ `feat/m7-deploy` ล่าสุด → โดเมน `*.vercel.app` ของโปรเจกต์ชี้มาที่ deployment นี้

push แก้ใน branch นี้เพิ่ม = ทำข้อ 1–3 ใหม่ (production ไม่เปลี่ยนเอง) · หลังผู้ใช้สั่ง merge เข้า `main` แล้ว push `main` = deploy production อัตโนมัติ ไม่ต้องทำขั้นนี้อีก

---

## Environment Variables

ชื่อและคำอธิบายเท่านั้น — ค่าจริงอยู่ใน Vercel · ตัวอย่างรูปแบบใน `apps/api/.env.example`, `apps/web/.env.example`

- **Type**: `Secret` = ค่าลับ (เปิด **Sensitive** ใน Vercel, เก็บในตัวจัดการรหัสผ่าน, หลุดแล้วต้องเปลี่ยน) · `Config` = ค่าตั้งค่า ไม่ลับ
- **turbo.json**: `env` = ค่าถูกฝังลงผลลัพธ์ตอน build จึงอยู่ใน cache hash · `pass` = `passThroughEnv` ส่งให้ build ได้แต่ไม่อยู่ใน hash (อ่านตอน runtime) · `–` = แอปไม่อ่าน ไม่ส่งให้ task ใด

### โปรเจกต์ api (`manydokk-api`, root `apps/api`)

| ชื่อ                             | Type   | บังคับ  | turbo.json | คำอธิบาย                                                                                                      |
| ------------------------------ | ------ | ----- | ---------- | ------------------------------------------------------------------------------------------------------------ |
| `NODE_ENV`                     | Config | ✅    | pass       | `production`                                                                                                 |
| `NODEJS_HELPERS`               | Config | ✅    | pass       | `0` — ปิด helper ของ Vercel ที่อ่าน body ก่อน Express (ไม่งั้น webhook Stripe เสีย raw body) · api ไม่บูตถ้าขาดบน Vercel |
| `ENABLE_EXPERIMENTAL_COREPACK` | Config | แนะนำ | –          | `1` — ให้ Vercel ใช้ pnpm เวอร์ชันตาม `packageManager` ใน `package.json` (Vercel อ่านก่อน install)                 |
| `MONGODB_URI`                  | Secret | ✅    | pass       | connection string ของ Atlas ที่ชื่อ database ลงท้าย `-prod` (ข้อ 1, มีรหัสผ่านอยู่ข้างใน)                                |
| `JWT_ACCESS_SECRET`            | Secret | ✅    | pass       | secret สุ่ม ≥ 32 ตัว (ข้อ 0) สำหรับ access token                                                                  |
| `JWT_REFRESH_SECRET`           | Secret | ✅    | pass       | secret สุ่ม ≥ 32 ตัว สำหรับ refresh token (ห้ามซ้ำค่าอื่น)                                                            |
| `JWT_ACCESS_TTL_SECONDS`       | Config | –     | pass       | อายุ access token (วินาที, ค่าเริ่มต้น 900)                                                                         |
| `REFRESH_TOKEN_TTL_DAYS`       | Config | –     | pass       | อายุ session (วัน, ค่าเริ่มต้น 30)                                                                                 |
| `WEB_ORIGIN`                   | Config | ✅    | pass       | URL ของ web แบบ `https://…` (CORS + ลิงก์ในอีเมล) หลายค่าคั่นด้วย `,`                                               |
| `WEB_PROXY_PATH`               | Config | ✅    | pass       | `/api` — path ที่ web proxy api → cookie `bb_refresh` เป็น first-party ที่ `/api/auth`                            |
| `PROXY_SECRET`                 | Secret | ✅    | pass       | secret สุ่ม ≥ 32 ตัว **ค่าเดียวกับของ web** — ใช้เชื่อ IP ลูกค้าที่ proxy ส่งมา (rate limit)                               |
| `CRON_SECRET`                  | Secret | ✅    | pass       | secret สุ่ม ≥ 32 ตัว — cron-job.org ส่งเป็น `Authorization: Bearer …`                                             |
| `PAYMENT_PROVIDER`             | Config | ✅    | pass       | `stripe` (production ปฏิเสธ `mock`)                                                                           |
| `STRIPE_SECRET_KEY`            | Secret | ✅    | pass       | `sk_test_…` (ข้อ 3)                                                                                           |
| `STRIPE_WEBHOOK_SECRET`        | Secret | ✅    | pass       | `whsec_…` ของ destination บน api (ข้อ 7)                                                                      |
| `BLOB_READ_WRITE_TOKEN`        | Secret | ✅    | pass       | ใส่ให้อัตโนมัติเมื่อ connect Blob store (ข้อ 5) — production ไม่เขียนรูปลงดิสก์                                           |
| `BLOB_STORE_ID`                | Config | –     | –          | Vercel ใส่เองพร้อม Blob store · ไม่ได้ใช้ (api ส่ง token เอง SDK จึงไม่ใช้ OIDC + store id)                           |
| `BLOB_WEBHOOK_PUBLIC_KEY`      | Config | –     | –          | Vercel ใส่เองพร้อม Blob store · ไม่ได้ใช้ (ไม่มี client upload)                                                     |
| `BREVO_API_KEY`                | Secret | ✅    | pass       | API key ของ Brevo (`xkeysib-…`, ข้อ 2)                                                                        |
| `EMAIL_FROM`                   | Config | ✅    | pass       | อีเมลผู้ส่งที่ยืนยันใน Brevo                                                                                         |
| `OWNER_EMAIL`                  | Config | ✅    | pass       | อีเมลเจ้าของร้าน — บัญชีนี้เป็น admin ถาวร (ข้อ 11)                                                                   |
| `RATE_LIMITS`                  | Config | –     | pass       | ไม่ต้องตั้ง (ค่าเริ่มต้น `on`; production ปฏิเสธ `off`)                                                               |

ไม่ต้องตั้ง: `PORT`, `SNAPSHOT_DIR` (ใช้แค่ตอน dev — ประกาศ `pass` ไว้ใน turbo.json แล้ว), `SEED_*` (seed production ไม่ใช้), `VERCEL` (Vercel ตั้งเอง), `MONGOMS_DISABLE_POSTINSTALL` (อยู่ใน install command)

### โปรเจกต์ web (`manydokk`, root `apps/web`)

| ชื่อ                             | Type   | บังคับ  | turbo.json | คำอธิบาย                                                                         |
| ------------------------------ | ------ | ----- | ---------- | ------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_API_URL`          | Config | ✅    | env        | `/api` — เบราว์เซอร์เรียก api ผ่าน web เท่านั้น (ฝังตอน build)                          |
| `API_ORIGIN`                   | Config | ✅    | pass       | URL ของโปรเจกต์ api เช่น `https://manydokk-api.vercel.app` (proxy อ่านตอน runtime) |
| `PROXY_SECRET`                 | Secret | ✅    | pass       | ค่าเดียวกับ `PROXY_SECRET` ของ api (proxy อ่านตอน runtime)                          |
| `ENABLE_EXPERIMENTAL_COREPACK` | Config | แนะนำ | –          | `1` — pnpm ตาม `packageManager`                                                 |

ไม่ต้องตั้ง: `NEXT_PUBLIC_API_SAME_HOST_PORT` (`pnpm dev:lan` เท่านั้น — ประกาศ `env` ไว้แล้ว)

---

## สำหรับนักพัฒนา

### turbo.json กับ env

- Turbo รันแบบ strict: task เห็นเฉพาะตัวแปรที่ประกาศให้มันใน `turbo.json` · `web#build` และ `api#build` มี config ของตัวเอง ส่วน `build` ทั่วไป (= `@bloom-builder/shared#build`) ไม่ได้รับตัวแปรใดเลย
- Vercel ส่งรายชื่อ env ของโปรเจกต์มาใน `TURBO_PLATFORM_ENV` และ turbo เตือนทุกตัวที่ไม่ถึง **ทุก task** ในรอบนั้น รวม `shared#build` · การทำให้เงียบด้วยวิธีของ turbo คือส่ง secret ของ api เข้า build ของ shared ด้วย → build command จึงปิดการตรวจของ turbo (`TURBO_PLATFORM_ENV_DISABLED=1`) แล้วรัน `scripts/check-platform-env.mjs <app>#build` ก่อน ซึ่งตรวจเฉพาะ task ของแอป (เตือนอย่างเดียว ไม่ทำให้ build ล้ม)
- เพิ่มตัวแปรใหม่: ฝังตอน build (`NEXT_PUBLIC_*`) → `env` ของ `web#build` · อ่านตอน runtime → `passThroughEnv` ของ task แอปนั้น · Vercel สร้างเองแต่แอปไม่อ่าน → `PLATFORM_ONLY` ใน `scripts/check-platform-env.mjs`
- ลองบนเครื่อง (เหมือน Vercel): `TURBO_PLATFORM_ENV=API_ORIGIN,PROXY_SECRET node scripts/check-platform-env.mjs web#build` ไม่พิมพ์อะไร = ครบ

### ตรวจบนเครื่องก่อน deploy

- build แบบ production ทั้งสองแอป: `pnpm build` (turbo: shared → web `next build` + api `nest build`) · คำสั่งเดียวกับ Vercel: `cd apps/api && sh -c "$(node -p "require('./vercel.json').buildCommand")"` (เหมือนกันกับ `apps/web`)
- `vercel build` บน Windows ล้มด้วย `EPERM: operation not permitted, symlink` (Vercel CLI สร้าง symlink ใน cache ของ builder ซึ่ง Windows ไม่อนุญาตถ้าไม่เปิด Developer Mode) — ใช้บน macOS/Linux หรือ WSL ได้: `vercel link` แล้ว `vercel build --prod` ในแต่ละโปรเจกต์
- function ของ api คือ `apps/api/api/index.mjs` → `dist/serverless/index.mjs` (ES module: `@nestjs/*` v12 เป็น ESM อย่างเดียว และ runtime ของ Vercel ไม่ยอม `require()` ESM — `pnpm build` สร้างด้วย `scripts/build-serverless.mjs`, ตรวจด้วย `pnpm --filter api smoke:serverless`; Nest app สร้างครั้งแรกแล้วเก็บไว้ใน instance; connection Atlas ใช้ซ้ำข้าม invocation, pool ≤ 10)
- install บน Vercel ข้าม postinstall ของ `mongodb-memory-server` (`MONGOMS_DISABLE_POSTINSTALL=1` ใน `installCommand`) · บนเครื่องและ CI `pnpm install` ยังดาวน์โหลด binary ตามเดิม (`allowBuilds` ใน `pnpm-workspace.yaml`) และถ้าไม่มี binary เทสต์จะดาวน์โหลดเองตอนรันครั้งแรก
