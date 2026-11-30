# Bloom Builder — Project Spec (v0.1)

เว็บแอปร้านช่อดอกไม้แบบ portfolio piece: ลูกค้าเลือกดอกไม้ทีละดอกในฉาก 3D low-poly แล้วดอกจะเด้งไปลงช่อ เลือกกระดาษห่อและโบว์ได้ เซฟเป็น Preset (สูงสุด 5 อัน/บัญชี) แล้วสั่งซื้อจ่ายด้วย Stripe PromptPay (test mode)

> ร้านไม่มี "สินค้าสำเร็จรูป" — มีแค่ดอกไม้เดี่ยว กระดาษ และโบว์ ให้ลูกค้าผสมเอง

---

## 0. สถานะการตัดสินใจ

### ตัดสินใจแล้ว
| หัวข้อ | ข้อสรุป |
|---|---|
| FIFO | สต็อกดอกไม้แยกเป็น **ล็อต** ตามวันที่รับเข้า + วันหมดอายุ ตัดล็อตเก่าก่อน |
| ราคา | ราคาต่อดอก × จำนวน + กระดาษ + โบว์ + **ค่าจัดช่อ 100 บาท/ช่อ** + ค่าส่ง |
| จำกัด | สูงสุด **6 ดอก/ช่อ**, กระดาษ 1, โบว์ 1 |
| สต็อก | ตัดจริง ดอกที่หมดขึ้น **Sold Out** |
| Preset ที่มีดอกหมด | (M3.4) การ์ด Preset ขึ้นป้ายจำนวน "เลิกขายแล้ว n ดอก" / "หมดชั่วคราว n ดอก" (#9, รายชื่อดอกอยู่ใน tooltip) · ตอนเปิดเข้า builder **ข้ามดอกที่หมด/ไม่พอ** แล้วแจ้งว่าข้ามดอกไหน (ช่อที่ได้จึงสั่งได้ทันที) · กระดาษ/โบว์ที่เลิกขายใช้ค่าเริ่มต้นแทนพร้อมแจ้ง — แทนกติกาเดิม (ดอกเทาใน 3D + สั่งไม่ได้จนกว่าจะเอาออก) |
| Snapshot | เก็บ snapshot ช่อ (ข้อมูล + รูป) เป็นของจริงเมื่อ **ชำระเงินสำเร็จแล้วเท่านั้น** |
| ประวัติคำสั่งซื้อ | มี แสดงเฉพาะ order ที่จ่ายแล้ว |
| จัดส่ง | **กรุงเทพฯ และปทุมธานี** เท่านั้น เลือกวัน + ช่วงเวลา, ผู้รับคนละคนได้, มีข้อความการ์ด |
| ที่อยู่ | dropdown จังหวัด/เขต-อำเภอ/แขวง-ตำบล/รหัสไปรษณีย์, หลายที่อยู่, มีที่อยู่หลัก |
| Auth | Email/Password (เผื่อ LINE Login ในอนาคต) · (M5.1) **guest ใช้ builder ได้** (`/builder` ไม่ต้อง login) แต่บันทึก Preset / สั่งซื้อ / แท็บ Preset ต้องเข้าสู่ระบบ — ดู §6 · (M5.2) **ต้องยืนยันอีเมลก่อนเข้าสู่ระบบครั้งแรก** (ลิงก์ 24 ชม.) · ลืมรหัสผ่าน (ลิงก์ 1 ชม.) · เชิญ admin ทางอีเมล (7 วัน) · อีเมลส่งผ่าน **Brevo** (ผู้ส่ง = Gmail ที่ยืนยันใน Brevo ไม่มีโดเมนของตัวเอง → อีเมลอาจเข้า spam หน้า "เช็กอีเมล" จึงบอกให้ดูโฟลเดอร์ spam ด้วย) · rate limit เก็บใน MongoDB |
| Role | `customer`, `admin` |
| Payment | Stripe **test mode จริง** + webhook, มีโหมด mock สำรอง |
| 3D | ลูกค้าหมุน/ซูมได้ จัดดอกด้วยการสลับช่อง (ลาก/แตะ), ต้องมีรูป snapshot ใน order + admin |
| Deploy | (M7) **Vercel 2 โปรเจกต์ใน repo เดียว**: web (`apps/web`) + api (`apps/api`, NestJS เป็น Vercel Function) + MongoDB Atlas · web proxy `/api/*` → api (cookie first-party) · ขั้นตอนใน `docs/DEPLOY.md` |
| ภาษา | ไทย + อังกฤษ |
| 3D assets | สร้างใน **Blender ผ่าน blender-mcp** (ฟรี) |
| ชื่อร้าน | (M5.4) **manydokk** (เดิม laidokk) (ตัวเล็กทั้งหมด ไทยและอังกฤษใช้เหมือนกัน) = `BRAND_NAME` ใน `packages/shared/src/constants.ts` · ไฟล์แปลใช้ตัวแปร `{brand}` (เติมครั้งเดียวใน `apps/web/i18n/request.ts`) · อีเมล (หัวเรื่อง เนื้อหา ชื่อผู้ส่ง) ใช้ค่าเดียวกัน ไม่มี env ชื่อผู้ส่ง · ชื่อภายในคงเดิม: package `@bloom-builder/*`, database `bloom-builder-*`, cookie `bb_refresh`, key `bb_*` ใน storage, prefix เลข order `BB-`, ชื่อ repo/โฟลเดอร์ · โลโก้ (ดอก low-poly ในวงกลม cloud) ไม่มีตัวอักษรจึงคงเดิม |

### สมมติฐานที่ใช้ไปก่อน (แก้ได้)
- **A1** "6 ดอก" = 6 ก้านรวมกัน (ดอกชนิดเดียวกันซ้ำได้) · **ข้อความบนหน้าจอใช้หน่วย "ดอก" เสมอ** (M4.3: "6 ดอก", "3 / 6 ดอก", "ในช่อนี้ · 6 ดอก") ส่วนในโค้ดยังเรียก stem
- **A2** กระดาษและโบว์ **ไม่ตัดสต็อก** (ถือว่ามีเสมอ) — admin เปิด/ปิดการขายได้
- **A3** Preset ครบ 5 แล้วกดเซฟ → พาไปแท็บ Preset ให้ **ลบ หรือบันทึกทับ** อันที่ต้องการ (ไม่ลบเองอัตโนมัติ, M3.4)
- **A4** กล้อง **แยกตาม layout** (M3.1; M3.3 เหลือ 2 layout เลือกจากความกว้าง + แนวจอ): layout มือถือ (รวม iPad แนวตั้ง) เป็น "ไดโอรามามองด้านเดียว" (แรงบันดาลใจ Little Nightmares) หมุนได้จำกัด ±25° · เดสก์ท็อป (กว้าง ≥ 1024px และแนวนอน) หมุนรอบช่อได้ 360° แต่จำกัดมุมก้มเงย — รายละเอียดใน §6
- **A5** ~~ตำแหน่งสุ่มในโซนช่อ~~ → **ช่องวางตายตัว 6 ช่อง** (M3.1): ดอกลงช่องว่างตามลำดับเติม จัดใหม่ด้วยการสลับช่อง — รายละเอียดใน §6
- **A6** ดอกไม้ใน seed **12 ชนิด** (M6.5, ราคา/สีใน `docs/catalog-sources.md`) · จำนวนจริงไม่กระทบ schema
- **A7** ค่าส่งตั้งรายจังหวัด admin แก้ได้ (ค่าเริ่มต้น placeholder)
- **A8** (M4, ล็อกแล้ว — ค่าอยู่ใน `packages/shared/src/constants.ts`) ช่วงเวลาส่ง `DELIVERY_SLOTS` = 09-12 · 12-15 · 15-18 · ส่งได้ตั้งแต่ **พรุ่งนี้** (เวลา Asia/Bangkok) ถึงล่วงหน้าไม่เกิน **14 วัน** (`DELIVERY_MIN/MAX_DAYS_AHEAD`) · จองดอก `RESERVATION_TTL_MINUTES` = **15 นาที** · ข้อความการ์ด `CARD_MESSAGE_MAX` = **150 ตัวอักษร** (นับแบบ `.length`) · เลข order `BB-YYYYMMDD-nnnn` (วันที่สร้างตามเวลาไทย, counter รายวันแบบ atomic ใน collection `counters`) · snapshot WebP (quality 0.85 ลดลงจนไฟล์ ≤ 300 KB; เบราว์เซอร์ที่ไม่รองรับใช้ PNG) ≤ 800×800 และ ≤ 1.5 MB (`SNAPSHOT_*` ใน constants)

### ยังเปิดอยู่
- (ไม่มี — รายชื่อดอกและสีปิดแล้วใน M6.5)

---

## 1. Tech Stack & โครงสร้าง Repo

```
bloom-builder/
├─ apps/
│  ├─ web/          # Next.js (App Router) + TypeScript
│  └─ api/          # NestJS + TypeScript
├─ packages/
│  └─ shared/       # types, zod schemas, constants ที่ใช้ร่วมกัน
├─ assets/
│  └─ blender/      # .blend ต้นฉบับ + export script → ส่งออก .glb ไป apps/web/public/models
├─ docs/
│  └─ SPEC.md
├─ CLAUDE.md
└─ turbo.json / pnpm-workspace.yaml
```

| ชั้น | เครื่องมือ |
|---|---|
| Monorepo | pnpm workspaces + Turborepo |
| Web | Next.js, Tailwind CSS, next-intl (th/en), TanStack Query, Zustand (state ของ builder), react-hook-form + zod |
| 3D | three.js, @react-three/fiber, @react-three/drei, GSAP (animation เด้ง) |
| API | NestJS, Mongoose, Passport-JWT, zod (schema เดียวกับ shared, ไม่ใช้ class-validator), @nestjs/schedule (cron), Stripe Node SDK |
| DB | MongoDB Atlas ทั้ง dev และ production (cluster เดียว แยก database: `bloom-builder-dev` / `bloom-builder-test` / `bloom-builder-prod`) — ไม่ใช้ Docker |
| รูป snapshot | Vercel Blob (Hobby) · dev ไม่มี token = ดิสก์ local |
| Test | Jest (api), Playwright (e2e flow สั่งซื้อ) |

**`packages/shared/constants.ts`**
```ts
export const MAX_STEMS_PER_BOUQUET = 6;
export const MAX_PRESETS_PER_USER = 5;
export const ARRANGEMENT_FEE_SATANG = 10_000; // 100 บาท
export const RESERVATION_TTL_MINUTES = 15;
export const DELIVERY_PROVINCES = ['bangkok', 'pathum_thani'] as const;
export const DELIVERY_SLOTS = ['09-12', '12-15', '15-18'] as const;
export const CARD_MESSAGE_MAX = 150;
```

> **เงินเก็บเป็นสตางค์ (integer) ทุกที่** — ตรงกับหน่วยที่ Stripe ใช้กับ THB และเลี่ยงปัญหาทศนิยม

---

## 2. Data Model (MongoDB)

### `users`
```ts
{
  _id, email (unique, lowercase), passwordHash, role: 'customer'|'admin',
  name, phone, locale: 'th'|'en',
  authProviders: [{ provider: 'local'|'line', providerId? }], // เผื่อ LINE
  addresses: [{
    _id, label, recipientName, recipientPhone,
    line1, subdistrict, district, province: 'bangkok'|'pathum_thani', postcode,
    note?, isDefault
  }],
  isDisabled: boolean, createdAt, updatedAt,
  emailVerifiedAt: Date | null,      // (M5.2) null = ยังไม่ยืนยัน → login ไม่ได้ (403 EMAIL_NOT_VERIFIED หลังตรวจรหัสผ่าน)
  unverifiedExpiresAt?: Date,        // (M5.2) ตั้งตอนสมัคร ลบเมื่อยืนยัน · TTL index → บัญชีที่ไม่ยืนยันใน 7 วันถูกลบเอง (ใช้ได้ทุก host ไม่ต้องมี cron)
  adminSince: Date | null, adminInvitedBy: ObjectId | null   // (M5.2) ทีม
}
```
- ที่อยู่ embed ไว้ใน user (จำนวนน้อย อ่านพร้อมกันเสมอ) — ต้องมี `isDefault` แค่ 1 อันเสมอ
- **ลบบัญชี (M5.2)**: admin ระงับได้ (`isDisabled`) แต่ **ลบจริงได้เฉพาะเจ้าของระบบ** (`DELETE /admin/customers/:id`) ใน transaction เดียว: ลบ user (ชื่อ อีเมล เบอร์ ที่อยู่) + presets + refreshSessions + emailTokens + adminInvites ถึงอีเมลนี้ + rateLimits ที่ใช้อีเมลเป็น key · **orders ไม่ลบ** (`userId` ยังชี้ไปที่ id เดิม) ที่อยู่จัดส่งที่ snapshot ไว้ใน order คงเดิม ทุกที่ที่หา user ของ order ไม่เจอแสดง "ลูกค้าที่ลบบัญชีแล้ว" (`AdminPerson.deleted`) · Preset ไม่มีไฟล์รูป (ไม่มีอะไรต้องลบบนดิสก์/Blob) · snapshot ของ order อยู่กับ order · ไม่ลบ `teamEvents` (ประวัติทีม) · ห้ามลบเมื่อมี order ที่ยังไม่จบ (สถานะอื่นนอกจาก delivered/cancelled/expired) หรือยังต้องคืนเงิน → `409 ACCOUNT_HAS_OPEN_ORDERS { orders: [{ orderNo, status }] }` · ผู้เรียกไม่ใช่ owner → `403 OWNER_ONLY` · เป้าหมายเป็น owner → `403 OWNER_PROTECTED` · เป็น admin → `403 ACCOUNT_IS_ADMIN` (ถอดสิทธิ์ก่อน) · **(M5.3, #8) ลบพร้อม checkout**: checkout เขียน `users.lastCheckoutAt` ใน transaction เดียวกับการจองดอก การลบจึงชนกับ checkout ที่ค้างอยู่ (write conflict → MongoDB ให้ commit ได้ฝั่งเดียว อีกฝั่ง retry): checkout ชนะ → การลบ retry แล้วเจอ order `pending_payment` → 409 · การลบชนะ → checkout ไม่สร้าง order ไม่ตัดสต็อก ตอบ `401 AUTH_UNAUTHORIZED` · ไม่มี order ที่ไม่มีเจ้าของ (มีเทส concurrent)

### `flowers`
```ts
{
  _id, slug (unique), name: { th, en }, description: { th, en },
  pricePerStemSatang, colorHex, modelKey,   // เช่น 'rose_red' → /models/flower_rose_red.glb
  thumbnailUrl, isActive, deletedAt?        // soft delete
}
```

### `stockLots` (หัวใจของ FIFO)
```ts
{
  _id, flowerId, quantityReceived, quantityRemaining,
  receivedAt, expiresAt, note?, createdBy,
  adjustments: [{ qty, reason, at, by }]   // (M5) ตัดของเสีย: ลด quantityRemaining เท่านั้น (conditional $gte) quantityReceived คงเดิม
}
// index: { flowerId: 1, receivedAt: 1 }, { expiresAt: 1 }
```

### `options` (กระดาษ + โบว์)
```ts
{ _id, type: 'paper'|'ribbon', name: { th, en }, colorHex, priceSatang, isActive, sortOrder }
```

### `presets`
```ts
{
  _id, userId, name,
  stems: [{ flowerId, slot }], // ≤ 6 · slot = 0–5 ช่องของช่อใหญ่ (ดู §6) ไม่ซ้ำกันในช่อเดียว
  paperId, ribbonId, createdAt, updatedAt
}
// index: { userId: 1, updatedAt: -1 }
```
- name 1–40 ตัวอักษร (trim) · stems 1–6 slot ห้ามซ้ำ (`PRESET_SLOT_TAKEN`) · ดอก/กระดาษ/โบว์ต้องมีอยู่และเปิดขายตอนบันทึก (`PRESET_UNKNOWN_ITEM`) · ครบ `MAX_PRESETS_PER_USER` แล้วสร้างไม่ได้ (`409 PRESET_LIMIT`) · **ไม่จอง stock** · ไม่เก็บใบแซม (สร้างจาก stems ตอนแสดงผล)
- อ่านทุกครั้งได้สถานะเทียบ catalog วันนี้ (`availability`): `ok` / `sold_out` (ดอกไหน ต้องการ/เหลือกี่ก้าน — รวมดอกที่ถูกลบหรือปิดขาย) / `discontinued` (กระดาษ/โบว์ที่เลิกขาย ชื่ออะไร) + `priceSatang` = ราคาวันนี้ของสิ่งที่จะโหลดได้จริง (ฟังก์ชันราคาใน shared, กระดาษ/โบว์ที่เลิกขายคิดเป็นค่าเริ่มต้น)

### `orders`
```ts
{
  _id, orderNo (เช่น BB-20261114-0007), userId,
  status: 'pending_payment'|'paid'|'preparing'|'out_for_delivery'|'delivered'|'cancelled'|'expired',
  // ---- snapshot (ไม่อ้างอิงข้อมูลที่แก้ได้) ----
  stems: [{ flowerId, name: {th,en}, colorHex, unitPriceSatang, slot }], // slot รูปแบบเดียวกับ presets
  lotAllocations: [{ lotId, flowerId, qty }],
  paper:  { optionId, name: {th,en}, colorHex, priceSatang },
  ribbon: { optionId, name: {th,en}, colorHex, priceSatang },
  pricing: { stemsSatang, paperSatang, ribbonSatang, arrangementSatang, deliverySatang, totalSatang },
  delivery: { address: {...snapshot}, date, slot, cardMessage? },
  snapshotKey,                             // (M4.4) เก็บแค่ key ของ storage (local `pending|orders/<file>` · Blob = URL ของ blob) pending → orders เมื่อจ่าย, ลบเมื่อ expired · ไม่เก็บ URL: response สร้าง `snapshotImageUrl` ตอนส่ง (local = origin ของ api ที่ client เรียกอยู่ เช่น http://<LAN IP>:4000 · Blob = URL ของ blob · expired = null) · order เก่าย้ายด้วย `pnpm --filter api migrate:snapshot-keys` · เว็บ: รูปโหลดไม่ได้ = placeholder ไอคอนช่อจาง ๆ (ไม่ใช่ไอคอนรูปเสียของเบราว์เซอร์)
  sourcePresetId?,                          // สั่งตรงจาก Preset (เก็บไว้เป็นข้อมูล)
  payment: { provider: 'stripe'|'mock', paymentIntentId, status: 'pending'|'succeeded'|'failed'|'canceled', paidAt?,
             refundStatus: 'none'|'manual_required'|'refunded' },   // (M5) manual_required = admin ยกเลิกหลังจ่าย หรือจ่ายหลังหมดเวลา · admin กด "คืนเงินแล้ว" → refunded (คืนผ่าน Stripe จริงใน M7)
  cancelReason?,                            // (M5) เหตุผลที่ admin ยกเลิก
  reservationExpiresAt,
  statusHistory: [{ status, at, by, type, note? }],  // by: customer | payment | system | admin:<id> · type: change | revert (M5.1; ไม่มี = change) · note = เหตุผลยกเลิก/ย้อน · revert: status = สถานะที่ย้อนกลับไป
  createdAt, updatedAt
}
// index: { userId: 1, createdAt: -1 }, { status: 1, reservationExpiresAt: 1 }, { 'payment.paymentIntentId': 1 }, (M5) { 'delivery.date': 1, status: 1 }, { 'payment.paidAt': 1 }
```
- `counters` `{ _id: 'orderNo:YYYYMMDD', seq }` — เลข order รายวัน ($inc + upsert นอก transaction; checkout ที่ล้มทำให้เลขข้ามได้)
- `processedEvents` `{ _id: <event id>, type, processedAt }` — webhook/mock ที่ประมวลผลแล้ว (บันทึกใน transaction เดียวกับการเปลี่ยนสถานะ)
- order `pending_payment` = สถานะชั่วคราว **ไม่แสดงในประวัติลูกค้า** → จ่ายสำเร็จเปลี่ยนเป็น `paid` จึงถือว่าเป็น snapshot ถาวร
- หมดเวลา/จ่ายล้มเหลว → `expired` และคืนสต็อก
- ลูกค้าเห็นใน `/me/orders` เฉพาะ `paid` ขึ้นไป (`CUSTOMER_ORDER_STATUSES`) · `GET /me/orders/:id` เจ้าของดูได้ทุกสถานะ (ใช้ poll ตอนจ่ายเงิน) ของคนอื่น = 404
- (M5.1) **ย้อนสถานะ (admin "แก้ไขสถานะ")**: ทีละ 1 ขั้นใน `paid → preparing → out_for_delivery → delivered` (`previousOrderStatus`) ห้ามย้อนไป `pending_payment` ห้ามกู้ `cancelled`/`expired` · ต้องมีเหตุผล · บันทึกเป็น entry `type: revert` · ไม่แตะสต็อก (ทุกสถานะในช่วงนี้ถือดอกชุดเดียวกัน) · ลูกค้าเห็น `statusHistory` ที่ replay แล้ว (`customerStatusHistory`): revert ไป S ตัดรายการหลัง S ตัวล่าสุดทิ้ง จึงไม่เห็น revert และ timeline ตรงกับสถานะปัจจุบัน · admin เห็นครบพร้อมเหตุผล

### อีเมลและทีม (M5.2)
```ts
emailTokens  { purpose: 'verify_email'|'reset_password', userId, tokenHash (sha256, unique), expiresAt, usedAt, purgeAt,
               next?, bouquet? }          // verify 24 ชม. · reset 1 ชม. · ใช้ครั้งเดียว (conditional usedAt: null) · TTL ที่ purgeAt = หมดอายุ + 7 วัน (ยังตอบได้ว่า "หมดอายุ"/"ใช้แล้ว")
adminInvites { email, tokenHash, locale, invitedBy, expiresAt (7 วัน), acceptedAt, acceptedBy, revokedAt, revokedBy }
teamEvents   { type: invited|invite_resent|invite_revoked|joined|removed, actorId, email, userId, at }   // บันทึกว่าใครเชิญ/ใครถอด
rateLimits   { _id: '<rule>:<subject>', count, resetAt }   // TTL ที่ resetAt
```
- token สุ่ม 32 byte (base64url) อยู่ในลิงก์เท่านั้น DB เก็บแค่ hash · `next` (path ในเว็บ) + `bouquet` (ช่อของ guest) ติดไปกับ token ยืนยันอีเมล เพราะลิงก์มักเปิดในแท็บ/เบราว์เซอร์อื่นที่ไม่มี sessionStorage เดิม
- บัญชีก่อน M5.2 ถือว่ายืนยันแล้ว: `pnpm --filter api migrate:email-verified` (emailVerifiedAt = createdAt · admin ได้ adminSince) รันแล้วกับ dev + test · seed ตั้งค่านี้ให้บัญชีที่สร้างเอง
- **rate limit** (`RATE_LIMITS` ใน shared): login 30/15 นาทีต่อ IP + 10/15 นาทีต่ออีเมล · สมัคร 10/ชม.ต่อ IP · อีเมลทุกชนิดถึงที่อยู่เดียว 1 ฉบับ/60 วิ และ 5/ชม. · ขอส่งอีเมล 20/ชม.ต่อ IP → `429 RATE_LIMITED { retryAfterSeconds }` + header `Retry-After` · window เริ่มที่ครั้งแรก นับด้วย pipeline update ครั้งเดียว (atomic) ใน MongoDB จึงใช้ได้บน serverless · `RATE_LIMITS=off` ได้เฉพาะเทส · IP = `req.ip` (`trust proxy` 1 hop ใน production)
- **เจ้าของระบบ (owner)**: บัญชีที่อีเมลตรง `OWNER_EMAIL` (env บังคับ ยกเว้น `NODE_ENV=test` · ไม่เขียนอีเมลลงโค้ด/seed/เอกสาร) เป็น admin ที่ยืนยันอีเมลแล้วและไม่ถูกระงับเสมอ (`OwnerService`): ตั้งตอน api บูต (idempotent ทำเฉพาะเมื่อมีบัญชีนี้อยู่แล้ว) และทุกครั้งที่บัญชีนี้เข้าสู่ระบบ (login / ลิงก์ยืนยันอีเมล / reset password / สมัครผ่านคำเชิญ) · **ยกระดับเฉพาะบัญชีที่ยืนยันอีเมลแล้ว** — ใครก็สมัครด้วยอีเมลนี้ได้ บัญชีที่ยังไม่ยืนยันจึงไม่ถูกแตะจนกว่าจะเปิดลิงก์ยืนยัน · ถอดสิทธิ์ / ระงับ / ลบ / เชิญอีเมลนี้ → `403 OWNER_PROTECTED` (ระบบไม่มีทางเปลี่ยน role อื่น) · แก้ชื่อ/เบอร์ได้ตามปกติ · admin ระงับกันเองพร้อมกันจนเหลือ 0 คนไม่ได้ เพราะ owner ยังอยู่เสมอ
- admin ขั้นต่ำ 1 คน: ถอดตัวเองไม่ได้ (`ADMIN_SELF_REMOVE`) · ถอดใน transaction ที่ `$inc` เอกสาร `counters._id = lock:adminTeam` ก่อน → ถอดกันเองพร้อมกันจะชนกันแล้ว retry (อีกฝ่ายไม่ใช่ admin แล้ว = 403) ไม่เกิด write skew · ตรวจ admin ที่ active อื่น ≥ 1 (`ADMIN_LAST`)

### `deliveryZones`
```ts
{ _id, province: 'bangkok'|'pathum_thani', feeSatang, isActive }
```

---

## 3. สต็อกแบบ FIFO

**สต็อกที่ขายได้** ของดอกหนึ่ง = ผลรวม `quantityRemaining` ของล็อตที่ `expiresAt >= วันจัดส่ง` (ดอกต้องยังสดในวันที่ส่ง)
- หน้า builder ยังไม่รู้วันส่ง → ใช้ `expiresAt >= พรุ่งนี้` เป็นค่าประมาณ แล้วตรวจซ้ำตอน checkout ด้วยวันส่งจริง

**การตัดสต็อก (ตอนกด checkout)** — ต้องอยู่ใน MongoDB transaction:
1. แต่ละดอก: ดึงล็อตที่ยังใช้ได้ เรียง `receivedAt` จากเก่าไปใหม่
2. ไล่ตัดทีละล็อตด้วย conditional update `{ _id, quantityRemaining: { $gte: n } }` → `$inc: -n`
3. ถ้าตัดไม่ครบ → abort transaction → ตอบ 409 พร้อมรายชื่อดอกที่ไม่พอ
4. บันทึก `lotAllocations` ลง order (เพื่อคืนเข้าล็อตเดิมได้)

**การคืนสต็อก**: เมื่อ webhook `payment_intent.payment_failed` / `canceled` หรือ cron (ทุก 1 นาที) เจอ order `pending_payment` ที่เลย `reservationExpiresAt` → คืนตาม `lotAllocations` + ยกเลิก PaymentIntent
- **(M7) ปล่อยแบบ lazy** (Vercel Hobby ไม่มี cron ทุกนาที): ก่อนอ่านสต็อกทุกครั้ง (`SellableStockService` → catalog, preset, dashboard + ตารางดอก/ล็อตในหลังร้าน ผ่าน `ReservationReleaseGate`) และ **ใน transaction ของ checkout ก่อนตัดสต็อก** (เฉพาะ order ที่ถือดอกชนิดเดียวกัน) → order ที่เลยเวลาเป็น `expired` + คืนสต็อก โดยไม่ถาม Stripe ใน transaction · PaymentIntent ที่ยังเปิดอยู่ถูกยกเลิกหลัง commit (`payment.providerCancelPending` ค้างไว้ถ้า Stripe ไม่ตอบ) · ถ้าจ่ายสำเร็จไปแล้ว = จ่ายหลังหมดเวลา (`manual_required`) เหมือน webhook มาช้า · checkout ที่ abort ทำให้การปล่อยย้อนกลับด้วย (อ่านครั้งต่อไปปล่อยใหม่)
- **(M7) cron ภายนอก**: `POST /internal/expire-reservations` + `Authorization: Bearer <CRON_SECRET>` (cron-job.org ทุก 5 นาที) = รอบ expiry เต็ม (ยกเลิก PaymentIntent ก่อน แล้ว expire) + ยกเลิก PaymentIntent ที่ค้างจาก lazy release · secret ผิด/ไม่มี → 401 · ไม่ตั้ง `CRON_SECRET` → 404 · api ที่รันค้าง (`pnpm dev`) ยังมี cron ในตัวทุก 1 นาที ส่วนบน Vercel (`src/serverless.ts`) หยุด cron ในตัว

**Sold Out**: สต็อกที่ขายได้ = 0 → การ์ดดอกใน picker เป็นสีเทา + ป้าย Sold Out กดไม่ได้ · เหลือน้อยกว่าที่ช่อต้องใช้ → แสดง "เหลือ n"

**ล็อตหมดอายุ**: cron รายวันสรุปล็อตที่หมดอายุแล้วยังเหลือ (ของเสีย) ไปแสดงใน dashboard

> ⚠️ Transaction ต้องใช้ replica set — Atlas เป็น replica set อยู่แล้ว (ทั้ง dev และ prod) · unit/e2e test ของ api ใช้ `mongodb-memory-server` แบบ replica set

**Unit test ที่ต้องมี**: ตัดข้ามหลายล็อต, ข้ามล็อตหมดอายุ, สองคนซื้อดอกสุดท้ายพร้อมกัน (ต้องสำเร็จแค่คนเดียว), คืนสต็อกเข้าล็อตเดิม

---

## 4. การคิดราคา

```
total = Σ(pricePerStem) + paper.price + ribbon.price + 100฿ + deliveryZone.fee
```
- ฝั่ง web คำนวณเพื่อแสดงผลเท่านั้น **server คำนวณใหม่เสมอ** ตอน checkout และใช้ค่าของ server เป็นจริง
- ฟังก์ชันคำนวณอยู่ใน `packages/shared` ใช้ร่วมกันทั้งสองฝั่ง

---

## 5. การชำระเงิน (Stripe PromptPay — test mode)

```
[web] กด "ชำระเงิน"
  → POST /checkout { stems, paperId, ribbonId, addressId, deliveryDate, deliverySlot, cardMessage?, snapshotImage, sourcePresetId? }
[api] validate (ที่อยู่ของตัวเอง + เขตส่งเปิดอยู่, วันส่ง, ดอก/กระดาษ/โบว์เปิดขาย, รูป WebP/PNG) → คำนวณราคาใหม่ (shared)
      → transaction: ตัดสต็อก FIFO + สร้าง order(pending_payment) → บันทึก snapshot (pending)
      → stripe.paymentIntents.create({ amount, currency:'thb', allowed_payment_method_types:['promptpay'],
          payment_method_data:{ type:'promptpay', billing_details:{ email } }, confirm:true, metadata:{orderId, orderNo} })
      → เก็บ next_action.promptpay_display_qr_code (ลิงก์ ไม่เก็บรูป) ไว้ที่ order.payment.qr
      → ตอบ { orderId, orderNo, provider, mockPaymentId, totalSatang, reservationExpiresAt }
      (สต็อกไม่พอ → 409 CHECKOUT_OUT_OF_STOCK + รายชื่อดอก/ต้องการ/เหลือ · Stripe ล่ม → order expired ทันที + 502
       · เก็บรูป snapshot ไม่ได้ เช่น Blob store เป็น Private → 503 SNAPSHOT_STORAGE_UNAVAILABLE ยังไม่จองอะไร)
[web] /account/orders/:id แสดง QR ในการ์ดของหน้าเอง (M7.1) จาก GET /me/orders/:id → payment.qr
      { imageUrlPng, imageUrlSvg, hostedInstructionsUrl, expiresAt, testMode } — ไม่โหลด Stripe.js
[api] POST /webhooks/stripe (raw body + verify signature)
      payment_intent.succeeded → order = paid, ยืนยันรูป snapshot
      payment_intent.payment_failed / canceled → expired + คืนสต็อก
[web] /account/orders/:id poll GET /me/orders/:id ทุก 3 วิ (เฉพาะแท็บที่เปิดอยู่) จนสถานะเปลี่ยน → "สั่งซื้อสำเร็จ" (เสียง + กลีบดอก) / "หมดเวลา"
```
- **QR ในหน้า order (M7.1)**: `payment.qr` มีเฉพาะ order `pending_payment` ที่การจองยังไม่หมดและ QR ยังไม่หมดอายุ (`expiresAt` ถ้า Stripe ให้มา) · order ที่ไม่มี QR (สร้างก่อน M7.1 หรือ Stripe ยังไม่ให้) → api retrieve PaymentIntent, confirm ใหม่ถ้าอยู่ที่ `requires_payment_method` แล้วเก็บไว้ (poll ทุก 3 วิไม่เรียก Stripe ซ้ำ) · Stripe ล่ม → `qr: null` หน้าเว็บขึ้น "กำลังเตรียม QR…" และขอใหม่รอบ poll ถัดไป
  - `testMode` api ตัดสิน (`sk_test_`/`rk_test_` หรือ mock) web ห้ามเดาเอง · **โหมดทดสอบ**: ไม่แสดงรูป QR ของ Stripe (แอปธนาคาร/กล้องสแกนไม่ได้) web วาด QR ของ `hostedInstructionsUrl` เอง (`lib/checkout/qr.ts`, SVG สี `ink` บน `cloud`) + ป้าย "โหมดทดสอบ" + ข้อความ "สแกนด้วยกล้องมือถือเพื่อจำลองการจ่าย (ไม่ใช่แอปธนาคาร)" + ลิงก์ "จำลองการสแกน" (แท็บใหม่ — จอ < md เป็นปุ่มหลัก, จอกว้างเป็นปุ่มรอง) · **โหมดจริง** (`sk_live_`): รูป QR ของ Stripe (`imageUrlSvg` แล้ว `imageUrlPng`) + ปุ่ม "บันทึก QR" เฉพาะจอ < md (ดาวน์โหลด PNG, CORS ไม่ผ่าน → เปิดรูปในแท็บใหม่) ไม่มีปุ่มจำลอง
  - QR หรือการจองหมดเวลา → ซ่อน QR แสดงข้อความตามสถานะเดิม (หมดเวลา → หน้า expired เมื่อ poll เห็น)
  - **mock ใช้ path เดียวกัน**: `payment.qr.hostedInstructionsUrl` = `GET /payments/mock/:id/scan` บน api (origin ตาม request เหมือนรูป snapshot) หน้า HTML ไทย/อังกฤษ ไม่ต้อง login (id สุ่มคือกุญแจ เหมือนหน้าของ Stripe) ปุ่ม "จำลองจ่ายสำเร็จ / ล้มเหลว" → `POST /payments/mock/:id/scan` → handler เดียวกับ webhook · e2e เดินทางนี้ (เห็น QR → แท็บใหม่จำลองจ่าย → หน้าเดิมเปลี่ยนเป็นชำระแล้วโดยไม่รีโหลด)
- field ที่ api ไม่ได้อ่าน (เช่นราคาที่ web คำนวณ) ถูกตัดทิ้ง ไม่ถูกใช้
- Cron ทุก 1 นาที (api ที่รันค้าง; บน Vercel = lazy release + cron ภายนอกทุก 5 นาที ดู §3): `pending_payment` ที่เลย `reservationExpiresAt` → ยกเลิก PaymentIntent → `expired` + คืนสต็อกเข้าล็อตเดิม (ถ้า Stripe บอกว่าจ่ายสำเร็จไปแล้ว → `paid` แทน) · ทุกการเปลี่ยนสถานะเป็น conditional update บน `status` ใน transaction จึงรันซ้ำ/ชนกับ webhook ได้ปลอดภัย
- จ่ายสำเร็จหลัง order หมดเวลาแล้ว (กรณีแข่งกันพอดี) → order ยังเป็น `expired` แต่ `payment.status = succeeded` + `payment.refundStatus = manual_required` (M5: ป้าย "จ่ายหลังหมดเวลา · ต้องคืนเงิน" ในหลังร้าน กรองด้วย `?needsRefund=true`) + log
- webhook ต้อง **idempotent** (เก็บ event id ที่ประมวลผลแล้ว)
- **ไม่มี Stripe.js ในเว็บ** (M7.1 แทนที่ M4.3): api confirm PaymentIntent เอง web ไม่มี `@stripe/stripe-js` และไม่ต้องมี publishable key · เทส: `PaymentPanel.test.tsx`, `lib/checkout/qr.test.ts` (QR ที่วาดอ่านกลับด้วย jsQR ได้ตรง), api `stripe-payment.provider.spec.ts` / `order.mapper.spec.ts`, e2e `checkout.spec.ts`
- dev: `stripe listen --forward-to localhost:4000/webhooks/stripe`
- PromptPay ต้องใช้บัญชี Stripe ที่ประเทศไทย + สกุล THB → ถ้าสมัครไม่ได้ ใช้ `PAYMENT_PROVIDER=mock` (หน้า order แสดง QR โหมดทดสอบแบบเดียวกับ Stripe test mode ด้านบน · `POST /payments/mock/:id/succeed|fail` (ต้อง login) ยังมีไว้ให้เทสเรียกตรง → handler เดียวกับ webhook) · mock ใช้ได้เฉพาะ non-production (api ไม่ยอมบูตถ้า production + mock)
- Snapshot storage: Vercel Blob (`@vercel/blob`, `BLOB_READ_WRITE_TOKEN`, store แบบ **Public** — ตั้งตอนสร้าง เปลี่ยนทีหลังไม่ได้) หรือดิสก์ local (`SNAPSHOT_DIR`, serve ที่ `/snapshots/...` เฉพาะ dev) · production ต้องมี `BLOB_READ_WRITE_TOKEN`

---

## 6. 3D Builder

### มุมกล้อง (A4)
- เริ่มที่มุมหน้าตรงแบบไดโอรามา (เงยขึ้น 6°) ฉากเหมือนโต๊ะจัดดอกไม้ แสง studio นุ่ม อุ่นเพียงเล็กน้อย โทน low-poly flat shading
- ค่ากล้องทั้งหมดอยู่ไฟล์เดียว `apps/web/components/builder/scene/camera-config.ts` โหมดกล้องผูกกับ layout เดียวกับหน้า (ดู Layout ด้านล่าง):

| | layout เดสก์ท็อป | layout มือถือ (รวม iPad แนวตั้ง) |
|---|---|---|
| หมุนแนวนอน | 360° ไม่จำกัด | ±25° |
| ก้มเงย | 55°–90° จากแนวดิ่ง (ไม่มองจากบนลงตรงๆ ไม่ลอดใต้ช่อ) | (M4.5) 55°–94° จากแนวดิ่ง: ก้มมองลงในช่อได้เท่าเดสก์ท็อป · ด้านล่างเท่าเดิม (ต่ำกว่ามุมเริ่มต้น 84° ได้ 10° เห็นข้างเมฆ ไม่เห็นใต้เมฆ) |
| ซูม | 0.75–1.3 เท่าของระยะที่พอดีจอ | 0.7–1.25 เท่า |
| pan | ปิด | ปิด |
| ปุ่ม "หมุน" | +90° ต่อครั้ง (ปัดไปมุม 90° ที่ใกล้สุดก่อน) แบบ tween | วน 0° → +25° → −25° |

- ปุ่ม "รีเซ็ตมุมมอง" กลับมุมหน้าตรงทางที่สั้นที่สุด · เปลี่ยน layout (เช่นหมุนจอ iPad) แล้วกลับมุมหน้าตรงของโหมดใหม่
- tween มุมแบบ spherical (กล้องวิ่งรอบช่อ ไม่ตัดผ่านกลาง) · `prefers-reduced-motion` = ย้ายทันที
- ด้านหลังช่อต้องเรียบร้อยเมื่อหมุนไปดู: กระดาษทึบทั้งสองด้าน ไม่เห็นรูหรือด้านในกรวย

### Layout (Mobile first)
- เลือก layout จาก **ความกว้าง + แนวจอ** (`apps/web/lib/builder/layout-mode.ts`, CSS variant `desk:`):

| layout | เงื่อนไข | หน้าตา |
|---|---|---|
| มือถือ | ทุกจอที่ไม่ใช่เดสก์ท็อป (มือถือ + iPad แนวตั้งทุกขนาด) | แถวหมวดด้านบน → ฉาก 3D (≥ 40% ของความสูง) → bottom sheet carousel การ์ดแนวนอน (M4.2: ถ้ายังมีการ์ดด้านขวา ขอบขวา fade + ลูกศรจางเด้งเบา ๆ ซ่อนเมื่อเลื่อนสุด · reduced motion ไม่เด้ง) → แถบสั่งซื้อกลางล่าง · **โทรศัพท์ (M4.4)**: สัดส่วน header (แถวบน + แท็บหมวด) : ฉาก : แผงล่าง (การ์ด + แถบสั่งซื้อ) ≈ 1 : 3 : 1 (M4.5: 375×812 วัดได้ 130 : 480 : 202 · 390×844 = 130 : 512 : 202) — แท็บหมวดเป็นไอคอน 40px + ป้ายเล็ก การ์ด 64px แถวเดียว แถบสั่งซื้อ 44/56px · "ยังไม่รวมค่าส่ง" บรรทัดเล็กใต้แถบ (M4.5) · ช่อว่างไม่แสดงเหตุผล (กันที่บรรทัดไว้ กดสั่งซื้อ = toast) · ระยะขอบบนแผง → การ์ด 16px การ์ด → แถบ ~18px · จอกว้าง (≥ 768px) ขยายการ์ดเป็น ~96px และจำกัดความกว้างแถวหมวด/เนื้อหา sheet ไม่ให้ยืดโล่ง |
| เดสก์ท็อป | กว้าง ≥ 1024px และแนวนอน | rail หมวดแนวตั้ง · ฉาก · ปุ่มเครื่องมือ · แผง 4 คอลัมน์ทางขวา · แถบสั่งซื้อมุมขวาล่าง |

- กริดการ์ดทุก layout ใช้ความกว้างยืดหยุ่น (`minmax`) ไม่ใช้ความกว้างตายตัว การ์ดจึงไม่ซ้อนกัน
- ตัวนับก้าน: เดสก์ท็อปเป็นจุด 6 จุด + "4 / 6 ดอก" เหนือฉาก · layout มือถือเป็นแคปซูลแนวตั้งเล็ก (ไอคอนดอก + "4/6") อยู่ **overlay แถวเดียวกับปุ่มเครื่องมือ** (ตัวนับชิดซ้าย ปุ่มชิดขวา กึ่งกลางแนวตั้งร่วมกัน) ไม่บังช่อ · overlay รับ pointer เฉพาะปุ่ม พื้นที่ว่างยังลาก/หมุนฉากได้ · สั่นเมื่อเต็ม · `aria-label` "4 จาก 6 ดอก"
- แถบสรุป: ราคารวม · ปุ่ม สั่งซื้อ · **บันทึก Preset** อยู่ที่ header ของ builder: ปุ่มเดียว (ไอคอน + "บันทึก" + n/5) ทุกขนาดจอ (M4.1 รวม chip "Preset n/5" เข้าไปในปุ่ม) · มือถือมีปุ่ม ← กลับหน้าแรกแทนโลโก้

### การเพิ่มดอก (หัวใจของความเป็นเกม)
1. แตะการ์ดดอก (ทุกครั้งเพิ่มอีกหนึ่งก้าน, A1) → ดอก spawn ที่ตำแหน่งการ์ด (unproject จากจอ)
2. บินตามเส้นโค้ง bezier 650ms ไปยัง **ช่องว่างแรกตามลำดับเติม** ระหว่างทางหมุน 1 รอบ + ย่อขยาย
3. ลงจอดแบบเด้ง (GSAP `elastic.out(1, 0.55)` 450ms) แล้วเมฆยุบนิดหนึ่ง
4. ครบ 6 แล้วแตะเพิ่ม → ช่อสั่น + toast
5. **ลากการ์ดมาวางบนช่อ (เดสก์ท็อป, M4.3)** — คลิกเพิ่มแบบเดิมยังใช้ได้ (กดแล้วขยับเกิน 6px = ลาก): การ์ดย่อ (ghost) ห้อยใต้-ขวาของเมาส์ ปลายเมาส์คือจุดวาง · ระหว่างลาก ช่องว่างของช่อใหญ่ขึ้นวงจาง ๆ (olive) ที่ที่จะลงไฮไลต์ชัด (วงเข้ม + พื้นจาง / ดอกที่จะถูกแทนเรืองสี + วงเข้ม) ช่อเล็ก (≤ 3 ดอก) มีวงเดียวรอบช่อ · ปล่อยบนช่องว่าง → ลงช่องนั้น · ปล่อยบนดอก → **แทนที่** (ช่องเดิม, undo 1 ขั้น, ดอกชนิดเดียวกัน = ไม่ทำอะไร) · ปล่อยที่อื่นบนช่อ (หัวดอก กระดาษ ถึงโบว์) → ช่องว่างถัดไปตามลำดับเติม · ปล่อยนอกช่อ / Esc → ยกเลิก · ช่อเต็ม / สต็อกไม่พอ → การ์ดสั่นเบา ๆ + toast เดียวกับตอนคลิก (ช่อเต็ม: ตัวนับสั่นด้วย) · ดอกหมดลากไม่ได้ · ดอกบินเข้าช่อจากจุดที่ปล่อยด้วยอนิเมชันเดิม · reduced motion: ไม่สั่น ดอกปรากฏแบบ fade · มือถือ/แท็บเล็ตแนวตั้งยังใช้แตะ · กติกาการวางอยู่ที่ `apps/web/lib/builder/card-drop.ts` (มี unit test) · e2e `card-drag.spec.ts`

### ช่องวางดอก (A5, M3.1)
- **ช่อใหญ่ (4–6 ก้าน)**: 6 ช่องเรียง **2-3-1** (สามเหลี่ยมหัวกลับ, M6.4 รอบ 2) เลขช่องเรียงตามการอ่าน
  ```
      0   1         แถวหลัง: สูงสุด อยู่หลังสุด
    2   3   4       แถวกลาง: 3 อยู่ระดับเดียวกับแถว หรือถอยหลังเล็กน้อย ห้ามยื่นหรือชูขึ้น
        5           หน้า: ต่ำสุด อยู่หน้าสุด
  ```
- ประวัติ: M3.1 = สามเหลี่ยม 3-2-1 (แถวบนกับแถวกลางล้อมพื้นที่ว่างตรงกลางจนดูเป็นหลุม) · M6.4 รอบ 1 ลองทรงโดม (ช่องกลางชูขึ้นและยื่นมาหน้า) → ดูชูเกินไป เลิกใช้ · ยังไม่มีข้อมูล preset จริง จึงเปลี่ยนความหมายของ slot โดยไม่ทำ migration
- **ลำดับเติม** เมื่อเพิ่มดอก: กลาง-กลาง (3) → บน-ซ้าย (0) → บน-ขวา (1) → หน้า (5) → กลาง-ซ้าย (2) → กลาง-ขวา (4) · ลบแล้วช่องนั้นว่าง ดอกถัดไปลงช่องว่างแรกตามลำดับนี้
- **ช่อเล็ก (1–3 ก้าน)**: 1 = กลาง · 2 = คู่ด้านบน · 3 = 2 บน + 1 ล่าง
- state เก็บ `slot` (0–5) ของช่อใหญ่เสมอ ช่อเล็กเป็นแค่การแสดงผล: เรียงก้านตามเลขช่อง (ลำดับการอ่าน) แล้ววางลงตำแหน่งช่อเล็กตามลำดับ → เพิ่มก้านที่ 4 ช่อเปลี่ยนเป็นช่อใหญ่ (มีแอนิเมชัน) และกลับเป็นช่อเล็กเมื่อเหลือ 3 โดยไม่แก้ state ลำดับที่ผู้ใช้จัดจึงคงอยู่ทั้งไปและกลับ
- **ใบแซม (filler greenery, M6.4)**: ยูคาลิปตัส · เฟิร์น · ดัสตี้มิลเลอร์ — ของตกแต่งฟรีที่ระบบใส่ให้เอง **ไม่ใช่สินค้า**: ไม่มีราคา ไม่มี stock ไม่อยู่ใน catalog ไม่บันทึกใน preset/order ไม่กระทบ checkout ไม่นับในตัวนับก้าน
  - ทุกช่อมีใบแซมรอบหัวดอก (`FILLER_ANCHORS`: ช่อใหญ่ 7 กิ่ง ช่อเล็ก 4 กิ่ง) + ทุกช่องว่างของช่อใหญ่มี 2–3 กิ่งแทนหัวดอก (`EMPTY_SLOT_FILLERS`) แทนใบไม้ประดับแบบเดิม · กิ่งยาว 0.13 ใบเริ่มที่ 30% โคนปักลึกลงถึงพื้นรอง จึงเห็นใบมากขึ้น
  - ชนิด/การหมุน/ขนาด (85–100%) สุ่มแบบ deterministic **ต่อกิ่ง** จาก hash ของกิ่งนั้น + `slot:flowerId` ของช่องข้าง ๆ ที่กิ่งระบุไว้ (`near`, ช่องว่าง = `empty`) (`lib/builder/fillers.ts`) → ช่อเดิมได้หน้าตาเดิมทุกครั้ง ไม่กระพริบ · เพิ่ม/ลบดอก 1 ดอก ใบแซมที่ช่องอื่นไม่เปลี่ยน (มี unit test) · กิ่งข้างกันเริ่มรอบชนิดต่างกัน 3 ชนิดจึงผสมกัน
  - กติกา (unit test): ปลายกิ่งต่ำกว่ากลางหัวดอกที่อยู่ข้าง ๆ หรือด้านหลังกิ่ง (กิ่งที่อยู่หลังจุดกลางหัวดอกสูงเลยได้ เพราะบังหน้าดอกไม่ได้) · กิ่งที่อยู่หน้าหัวดอกต้องต่ำกว่าครึ่งล่างของหน้าดอก · ใบอยู่ในปากกระดาษ ห่างผนังด้านในอย่างน้อย 6 มม.
  - ใบแซมไม่รับ pointer (ไม่โดน raycast) · ช่องว่างยังมีเป้าล่องหนที่หัวดอก ให้แตะ/ลากดอกไปลงได้ตามเดิม
- หัวดอกอยู่ระดับปากกระดาษ: แถวกลาง/หน้า ฐานหัวต่ำกว่าขอบปากเล็กน้อย (ก้านที่โผล่เหนือขอบสั้นพอให้ใบของดอกเองปิด) · แถวหลังอยู่ในกระดาษ · กระดาษแผ่นหลังสูงกว่ายอดดอกแถวหลัง · ช่อใหญ่และช่อเล็กสมมาตรซ้าย-ขวา
- **พื้นรองในกรวย** (`PaperInner`, M6.4 รอบ 2): ราว 1/3 ของความสูงจากปลายล่างของกระดาษถึงขอบปากด้านหลัง (เดิมราว 2/3 จึงกินใบดอกและใบแซม) และอยู่เหนือโบว์เสมอ
- ก้านทุกก้านชี้จากคอกรวย (จุดผูกโบว์) ไปยังฐานหัวดอกของช่อง ยาวเท่ากันทุกดอก ปลายก้านจบในกรวยเหนือคอ → ไม่ทะลุกระดาษ และมองไม่เห็นก้านใต้ช่อ
- กติกาข้างบนมี unit test คุมทุกข้อ · ตัวเลขอยู่ใน `apps/web/lib/builder/bouquet-layout.ts` (ส่งออกให้ Blender ตาม §7)
- **Review pack** (`pnpm shots`): ภาพฉากชื่อคงที่ (ช่อ 3/4/5/6 ก้าน, มุม 3/4, มือถือ, กระดาษขาว/ดำ, light test) ลง `docs/review/<branch>/` (ไม่ commit) — api ถูก stub ในสคริปต์ ตั้งช่อผ่าน `window.__bbDebug` ที่มีเฉพาะ development build · `--ribbons` เทียบสีโบว์ · `--fps` วัด FPS เดสก์ท็อป/มือถือ (GPU และ SwiftShader)

### การจัดดอก (สลับช่อง)
- ดอกเลื่อนออกนอกช่องไม่ได้ การจัด = สลับ:
  - ลากดอกไปปล่อยบนดอกอื่น = สลับกัน · ปล่อยบนช่องว่าง (ใบแซม) = ย้ายไปช่องนั้น · ปล่อยที่อื่น = เด้งกลับที่เดิม
  - ระหว่างลาก ดอกตามนิ้วบนระนาบที่หันหน้าเข้ากล้อง ยกขึ้น 0.03 + เงาเข้มขึ้น เป้าหมายที่จะปล่อยขยายเล็กน้อย
  - แตะดอกหนึ่ง (เลือก) แล้วแตะอีกดอก = สลับ · แตะช่องว่าง (ใบแซม) = ย้ายดอกที่เลือกไปช่องนั้น · แตะดอกเดิมซ้ำ = ยกเลิก (สำหรับมือถือ)
  - คีย์บอร์ด/screen reader: แถบปุ่มช่องที่โผล่เมื่อได้โฟกัส ใช้ Enter แบบเดียวกับการแตะ + ประกาศผลการสลับผ่าน live region
- ลบ: แตะเลือกแล้วกดถังขยะ หรือปุ่ม Delete
- ย้อนกลับ (ปุ่ม/Ctrl+Z) ย้อนได้ทั้งการเพิ่ม ลบ สลับ ย้าย เปลี่ยนกระดาษ/โบว์
- ดอกเลื่อนไปช่องใหม่แบบ tween 0.45s (reduced motion = ย้ายทันที)
- เก็บ `{ id, flowerId, slot }` ของแต่ละก้านใน Zustand → ใช้เซฟ Preset / snapshot

### รูปทรงช่อ · กระดาษและโบว์
- กระดาษ + โบว์เป็น **โมเดล Blender** ต่อขนาด (`/models/wrap_large.glb`, `/models/wrap_small.glb`) โหลดผ่าน registry แบบเดียวกับดอกไม้ (`AVAILABLE_WRAP_MODELS` ใน `scene/models/available-models.ts`) · ขนาดที่ยังไม่มีไฟล์ หรือระหว่างโหลด ใช้ **procedural mesh เป็น fallback** · ไฟล์มาถึงแล้วเพิ่ม key อย่างเดียว ฉากไม่ต้องแก้ (สัญญาโมเดลใน §7)
- เปลี่ยนสี = เปลี่ยน `material.color` (tween 300ms) ได้ทั้งสองขนาด ทั้งโมเดลและ fallback
- **ช่อใหญ่** (ต้นแบบ "Bouquet4"): ดอกอยู่ในปากกระดาษ กระดาษแผ่นหลังสูงเป็นฉากหลัง คอรวบผูกโบว์ใหญ่ด้านหน้า (ห่วง 2 ห่วงพองยื่นออก หาง 2 เส้น) · ใต้โบว์เป็นแท่งกระดาษห่อเรียบ ยาวราว 2 เท่าของความกว้าง หน้าตัดเหลี่ยมหยาบ รอยพับใหญ่ 2–3 รอย มีแนวทบกระดาษพันเฉียง 1 แนว ปลายล่างตัดเฉียงเส้นเดียว มุมต่ำสุดแหลมทู่ · มองจากข้าง/หน้า/หลังเห็นเป็นแท่งเรียบ ปลายเปิดเห็นได้จากด้านล่างเท่านั้น (ชั้นกระดาษม้วนซ้อน + ปลายก้านลึกข้างใน) (ต้นแบบ `docs/design/refs/bouquet4.png`, `tail-simple-1..4.png`, `tail-open.png`)
- **ช่อเล็ก** (ต้นแบบ "Little-Bouquet"): กรวยม้วนแผ่นเดียว ปลายแผ่นพับเฉียงเป็นแฉกแหลม (ปากเฉียง ด้านหลังสูง) โบว์ราว 1/3 ของความสูงจากปลายล่างถึงปากหน้า ใต้โบว์เป็นแท่งกระดาษแบบเดียวกับช่อใหญ่
- fallback procedural: ช่อใหญ่ = กระดาษ 3 แผ่นซ้อนเหลื่อม ปลายแฉก แผ่นหลังสูงถึง `backdropY` ก้นหางปิด · ช่อเล็ก = แผ่นเดียวม้วนทบเกินรอบ
- กระดาษทุกแผ่นทึบทั้งด้านนอก/ใน และมีเบาะใบไม้ใต้ปากกรวย มองจากด้านหลังหรือด้านบนจึงไม่เห็นรู
- เปลี่ยนขนาดช่อ: กรวยยุบ → เปลี่ยน → เด้งคืน
- เปลี่ยนกระดาษ/โบว์มี animation เล็ก ๆ (กระดาษพองขึ้น/โบว์หมุน)
- ราคากระดาษเท่ากันทั้งช่อเล็กและช่อใหญ่ (สูตรราคาไม่เปลี่ยน)

### เมฆและช่อ
- **เมฆ** (M6.4 รอบ 2, อ้างอิง `docs/design/refs/cloud-1..5.png`): โมเดล `cloud.glb` ทรงกลม low-poly หลายลูกขนาดไม่เท่ากันรวมเป็นก้อนเดียว ด้านบนตัดแบนเป็นแท่นเล็ก ๆ · **ช่อตั้งบนเมฆพอดี** (ปลายล่างของช่อ = ยอดแบนของเมฆ ไม่จม ไม่ลอย) · มีเงา blob วงเล็กจาง ๆ บนยอดเมฆตรงจุดที่ปลายช่อตั้ง
- เมฆลอยเหนือหน้าเว็บ 0.025 มี **เงาวงรีฟุ้งจาง ๆ** ใต้เมฆ (blob texture บนแผ่นเดียว ไม่ใช้ drei ContactShadows) ทั้งชุดจึงดูวางอยู่บนหน้าเว็บ
- แสง studio นุ่ม (อ้างอิง `docs/design/refs/light-setup.jpg`): แสงหลัก directional เกือบขาว (อุ่นนิดเดียว) เฉียงบนด้านหน้า-ซ้าย ให้เหลี่ยม low poly ไล่โทน 3–4 ระดับ + hemisphere (ฟ้าขาวกลาง พื้นเทาอุ่นอ่อน) + แสงรองจาง ๆ · รอบ 2 เพิ่มคอนทราสต์ (ด้านมืดเข้มขึ้นราว 10–12%) แต่ด้านเงายังเป็นเทา ไม่ดำไม่น้ำตาล · tone mapping **Khronos PBR Neutral** · เกณฑ์ `pnpm shots` (`light-test.json`): ทรงกลมเทา `#bfbfbf` ด้านสว่าง R−B ≤ 8 · ทรงกลมขาวด้านสว่างไม่ถึง 255 (ค่าใน DESIGN.md §7)
- **เงา real-time เฉพาะในช่อ** (ดอกไม่ดูลอย): แสงหลัก castShadow · shadow camera ครอบแค่ช่อ · map 1024 (layout มือถือ 512) · PCF + radius (เทียบเท่า PCFSoft ซึ่ง three รุ่นนี้เลิกแล้ว) · ดอกไม้/ใบแซม cast · ดอกไม้/ใบแซม/กระดาษ receive · เงาเป็นเทาอุ่นโปร่ง (`shadow.intensity` 0.55) · เมฆไม่เกี่ยวกับเงานี้ · ไม่ใช้ post-processing หนัก (SSAO) ความนุ่มในร่องมาจาก AO ในโมเดล · `frameloop="demand"` ยังใช้ได้ (shadow map อัปเดตเฉพาะเฟรมที่ render)
- **layout เดสก์ท็อปเท่านั้น** เมฆพร้อมช่อขยับขึ้นลงช้า ๆ (±0.006, รอบละ 3.6 วิ) เงาพื้นย่อและจางลงตามความสูง และหยุดเมื่อแท็บถูกซ่อน (`visibilitychange`) หรือไม่มีการโต้ตอบ 8 วิ แล้วลอยต่อเมื่อมีการโต้ตอบ — `frameloop="demand"` จึงไม่ render ทิ้งตอนไม่มีคนใช้ · layout มือถือช่อนิ่ง · ปิดเมื่อ `prefers-reduced-motion`

### Preset (M3.4)
- **บันทึก**: ปุ่มบันทึกใน header → modal ตั้งชื่อ (ค่าเริ่มต้น "ช่อของฉัน n" เลขแรกที่ยังว่าง) · ช่อว่างบันทึกไม่ได้ · ครบ 5 → ปุ่มพาไปแท็บ Preset (A3) · session หมด → ไปหน้า login แล้วกลับมา ช่อเดิมยังอยู่ (ช่อที่จัดอยู่เก็บใน sessionStorage: stems/กระดาษ/โบว์ ไม่รวมประวัติ undo)
- **Guest (M5.1)**: `/builder` อยู่นอก `(protected)` (catalog เป็น public) — จัดช่อ หมุน undo เลือกกระดาษ/โบว์ได้ทุกอย่าง · ปุ่มบันทึก (ไม่มี n/5) / สั่งซื้อ / แท็บ Preset เปิด bottom sheet `GuestGate` "เข้าสู่ระบบหรือสมัครเพื่อบันทึก/สั่งช่อนี้" (ปุ่ม เข้าสู่ระบบ · สมัครสมาชิก · จัดช่อต่อก่อน) → `/login|/register?next=/builder?resume=save|order|presets` → กลับมา builder ช่อเดิมจาก sessionStorage แล้วทำต่อ: `save` เปิด modal บันทึก (ครบ 5 = ไปแท็บ Preset ตามเดิม) · `order` ถ่าย snapshot แล้วไป checkout · `presets` เปิดแท็บ Preset · header ของ builder: guest เห็นปุ่มข้อความ "เข้าสู่ระบบ" (มือถือด้วย) แทนเมนูบัญชี · e2e `guest.spec.ts`
- **แท็บ Preset ใน builder** และ **/account/presets**: การ์ดมีรูปย่อ 2-3-1 (สีดอก, ดอกที่หมดเป็นสีเทา) ข้างรูป (#9): ชื่อ (ตัดได้ 2 บรรทัด) + เมนู ⋯ · ป้ายสถานะใต้ชื่อ (ขึ้นบรรทัดใหม่ได้) · ราคาวันนี้ (เด่น) หรือ "ยังคิดราคาไม่ได้" บรรทัดเดียว · "6 ดอก · บันทึกเมื่อ 2 วันก่อน" (เวลา relative ตามวันปฏิทิน Asia/Bangkok) · ป้ายสถานะเป็นจำนวน ไม่ใช่รายชื่อ: พร้อมสั่ง / เลิกขายแล้ว n ดอก (ดอกที่ไม่ขายแล้ว ทุกก้าน, danger) / หมดชั่วคราว n ดอก (ยังขายแต่สต็อกวันนี้ไม่พอ นับก้านที่ขาด, salmon) / กระดาษ|โบว์|กระดาษและโบว์เลิกขายแล้ว (salmon) — มีหลายแบบขึ้นหลายป้าย รายชื่ออยู่ใน tooltip (`soldOutFlowers[].reason` จาก api, `presetBadges()` ใน `apps/web/components/builder/presets/preset-badges.ts`) · ไม่มี scroll แนวนอนที่ 320px · ปุ่มเปิด (ปุ่มรอง) / สั่งช่อนี้ (ปุ่มหลัก พื้น ink, M4.2) วางคู่กันถ้าพอ ไม่พอขึ้นแถวละปุ่ม (สูง ≥ 44px) · เมนู: เปลี่ยนชื่อ / บันทึกทับด้วยช่อปัจจุบัน / ลบ (ยืนยันก่อน)
- **เปิด**: ช่อปัจจุบันไม่ว่าง → ยืนยันก่อน · โหลดเป็น undo 1 ขั้น · ก้านอยู่ slot เดิม · ดอกที่หมด/ไม่พอข้าม (เก็บก้านแรกตามเลข slot) แล้วแจ้งชื่อ · กระดาษ/โบว์ที่เลิกขายใช้อันแรกที่ขายอยู่ แล้วแจ้ง · จาก /account/presets ไป `/builder?preset=:id` แล้วโหลดที่นั่น

### Snapshot
- ตอนกด checkout: ตั้งกล้องกลับมุมมาตรฐาน → render หนึ่งเฟรม 800×800 → `encodeSnapshot` (WebP quality 0.85 ลดลงจนไฟล์ ≤ `SNAPSHOT_TARGET_BYTES` 300 KB; ไม่รองรับ WebP → PNG) → แนบไปกับ checkout
- (M4) ถ่ายจากกล้องมาตรฐานแยกต่างหาก (`SnapshotCapture`) จึงไม่ขยับมุมที่ลูกค้าหมุนไว้ · ไม่มี WebGL → ใช้ภาพ 2D แบนแทน (ครีม + กรวย + จุดสีตาม slot) · เก็บไว้ใน sessionStorage (`bb_checkout`) คู่กับช่อ (`bb_bouquet`)
- (M4.1) api `put` ขึ้น Vercel Blob **ครั้งเดียว** ที่ `snapshots/<orderId>-<สุ่ม 16 hex>.webp` · pending/ถาวร ดูจากสถานะ order ใน DB จึง **ไม่ย้ายไฟล์ตอน `paid`** (ย้าย = copy + del = advanced op เพิ่มทุก order; Hobby ได้ 2,000 ครั้ง/เดือน) · `expired` → `del` (ไม่นับโควตา) · dev ที่ไม่มี token ใช้ดิสก์ local (`pending/` → `orders/` เมื่อจ่าย)
- เก็บ `slot` ของแต่ละก้านไว้ใน order ด้วย → admin กดดูแบบ 3D read-only ได้ภายหลัง (ตำแหน่งจริงคำนวณจาก `bouquet-layout.ts`)

### Performance
- lazy-load หน้า builder (`dynamic(..., { ssr:false })`)
- `dpr={[1, 2]}`, preload `useGLTF`, ใช้ instancing ถ้ามีดอกชนิดเดียวกันหลายก้าน
- งบประมาณ: ดอกละ ≤ 3,000 triangles, ไฟล์ ≤ 80KB หลังบีบอัด (M6.5 รอบ 2 ทำได้ ≤ 1,550 triangles / ≤ 27 KB), ใบแซม ≤ 600 triangles / ≤ 60KB, เมฆ ≤ 1,500 triangles / ≤ 80KB, ทั้งฉาก ≤ 3MB · ช่อ 6 ก้าน (M6.5: ดอกคละชนิด + ใบแซม 7 + กระดาษ/โบว์ + เมฆ) ทั้งฉาก ≈ 7.6–15k triangles (พีโอนี 6 ดอกมากสุด)
- (M6.5) **โหลดโมเดลดอกเฉพาะที่ใช้**: ไม่ preload ทุกดอกตอนเปิดหน้า · ดอกในช่อโหลดพร้อมช่อ · การ์ดดอกที่เลื่อนเข้าจอบอก `wantFlowerModel` (`lib/builder/model-prefetch.ts`) แล้วฉากโหลดตอนเบราว์เซอร์ว่าง (`FlowerModelPrefetch`) **(M5.3) หลังฉากวาดเมฆ + กระดาษจริงครั้งแรกแล้วเท่านั้น** (`lib/builder/scene-drawn.ts`, mark `bb:scene-drawn`; ไม่ขึ้นใน 10 วิ = เริ่มเลย) วัดด้วย `pnpm --filter web scene:time` · hero หน้าแรกโหลดเฉพาะดอกในช่อของมัน
- (M6.5) ไฟล์ดอกมี version ในชื่อ (`flower_rose.v1.glb`) → Next ส่ง `Cache-Control: immutable` 1 ปี (`next.config.ts`) · แก้โมเดลแล้วขึ้น version ใหม่
- (M5.3) **ไม่ค้างหน้าโหลด**: session ที่กู้จาก refresh cookie ตอนเปิดหน้าไม่ล้าง cache ของ TanStack Query (ไม่มีข้อมูลของคนอื่น) · เปลี่ยนผู้ใช้จริง (ออกจากระบบ / login คนอื่น) ใช้ `resetQueries()` ไม่ใช่ `removeQueries()` — query ที่หน้ากำลังโหลดอยู่ถูกลบจะถูกยกเลิกเงียบ ๆ แล้วหน้ารอไปตลอด (`AuthProvider.tsx`) · skeleton ที่ค้างเกิน `LOADING_STUCK_MS` (12 วิ, `lib/use-taking-long.ts`) บอกว่านานกว่าปกติพร้อมปุ่ม "ลองอีกครั้ง" · WebGL context หายแล้วเบราว์เซอร์ไม่คืนใน 1.5 วิ → mount canvas ใหม่ (`scene/context-loss.tsx`, สูงสุด 3 ครั้งต่อการเปิดหน้า) · `e2e/builder-reload.spec.ts`

### ระหว่างรอโมเดลจริง
- (M6.5) ดอกทุกชนิดในร้านมีโมเดลแล้ว · เหลือ **ตัวแทนแบบเดียว** (ลูกบอลเหลี่ยมบนก้าน สีตาม `colorHex`, `ProceduralFlower.tsx`) ใช้ระหว่างโมเดลกำลังโหลด และกับ modelKey ที่ไม่มีโมเดล · กระดาษ/โบว์ใช้ procedural fallback ระหว่างโหลดเหมือนเดิม

---

## 7. 3D Assets Pipeline (Blender + blender-mcp)

**มาตรฐานไฟล์ดอกไม้**
| รายการ | ค่า |
|---|---|
| ชื่อไฟล์ | `flower_<kind>.v<version>.glb` (M6.5) — version อยู่ใน `build_flower.py` `VERSIONS` = `FLOWER_MODEL_VERSIONS` ของเว็บ · สีต่างกันใช้โมเดลเดียวกัน (`rose_pink`/`rose_red`/`rose_white` → `rose`, `tulip_white` → `tulip`: `FLOWER_MODEL_ALIASES`) |
| แกน | Y-up, จุด origin อยู่ **ปลายก้านด้านล่าง** |
| ขนาด | ก้านยาว `flower.stemLength`, หัวดอกอยู่ในทรงกลมรัศมี `flower.headRadius` สูงไม่เกิน `flower.headHeight` — ค่าจริงอยู่ใน `bouquet-layout.json` (ดูข้อ "ดอกไม้" ด้านล่าง) |
| Shading | flat shading, low poly |
| วัสดุ | `Petal` (เปลี่ยนสีตาม `colorHex`) · `Stem` · `Leaf` · `Center` (ไม่บังคับ สีคงที่ต่อดอก) — ใน .blend ชื่อ `Petal.<kind>`/`Center.<kind>` (`export.py` ตัดท้าย) · COLOR_0 = AO |
| Triangles | ≤ 3,000 ต่อดอก · ไฟล์ ≤ 80KB |
| Export | glTF Binary (.glb) แล้วบีบด้วย `pnpm models:compress` (meshopt) · `pnpm models:check` ตรวจ |

**Style guide** (ให้ทุกดอกดูเป็นชุดเดียวกัน): โทนพาสเทลอิ่มตัวปานกลาง, ใบไม้สีเขียวโทนเดียวกันทุกดอก, กลีบเป็นแผ่นเหลี่ยมพับ ไม่โค้งมน

**ขนาดอ้างอิงของช่อ — แหล่งเดียว: `assets/blender/bouquet-layout.json`**
- สร้างจาก `apps/web/lib/builder/bouquet-layout.ts` ด้วย `pnpm layout:export` (มี unit test ว่าตรงกัน) → แก้ layout ที่ไฟล์ .ts แล้ว export ใหม่ · สคริปต์ Blender อ่านค่าจาก JSON เท่านั้น **ห้ามพิมพ์ตัวเลขซ้ำ** ในสคริปต์หรือ .blend
- หน่วยฉาก, Y-up, +Z = ด้านหน้าที่หันเข้ากล้อง
- ในไฟล์มี: ฐานหัวดอก + ทิศก้าน + ปลายก้านของทุกตำแหน่งทั้ง 2 ขนาด · ขอบปาก (จุดหักมุม: ก้น V หน้า, ข้างซ้าย/ขวา, ยอด/ร่องด้านหลัง + `edgeProfile` ความสูงขอบทุก 2° ให้โมเดลใช้แทนการคำนวณเอง) และรัศมีปาก x/z · คอ (y/รัศมี = จุดผูกโบว์) · ยอดกระดาษแผ่นหลัง (`backdropY`) · ปลายล่างของช่อ · ความยาวก้าน · ความสูง/รัศมีหัว · ช่วงใบ (`leafZone` ของ procedural, `modelLeafBase` ของโมเดล) · รัศมีก้าน

**สไตล์ faceted (ทุกโมเดล: ดอกไม้ทุกชนิด กระดาษห่อ โบว์)** ตาม DESIGN.md §7: ผิวเป็นสามเหลี่ยมใหญ่ขนาดและมุมไม่เท่ากัน พับตามเส้นพับไม่กี่เส้น ห้ามสร้างจาก grid วงแหวน × ซี่ · กลีบ = แผ่นเพชร/ห้าเหลี่ยมพับตามแนวโคน→ปลาย + แนวขวางที่จุดกว้างสุด (6–10 หน้าต่อกลีบ) · ใบ = เส้นพับกลางใบ + สามเหลี่ยมไม่กี่หน้า · จุดยอดขยับแบบสุ่ม seed คงที่ · กระดาษห่อ/โบว์ (M6.4): ใช้ผิวเดิมทุกจุดแต่ตัดหน้าใหม่ — กระดาษเก็บจุดบางส่วนของ grid แบบสุ่ม seed คงที่ (ขอบทั้งหมด ขอบปาก จุดใกล้หัวดอก สันพับ) แล้ว triangulate แบบ constrained Delaunay · ริบบิ้นแบ่งน้อยลง ขอบเหลื่อม เส้นทแยงสลับ จุดเอียงเล็กน้อย (แถบรัดคอคงเรียบเพื่อแนบกระดาษ)

**ดอกไม้ (`flower_<kind>.v<n>.glb`)** — `assets/blender/scripts/build_flower.py` (ทิวลิป) + `flower_<kind>.py` ต่อดอก (M6.5: กุหลาบ พีโอนี เดซี่ ไฮเดรนเยีย ลิลลี่ ทานตะวัน คาร์เนชั่น ยิปโซ) บนชิ้นส่วนร่วม `flower_kit.py` / `flower_parts.py` → `flowers.blend` · แต่ละดอกตรวจตัวเองตอน build (งบ วัสดุ origin หัวในทรงกลม ใบจาก `modelLeafBase` ปลายใบ ระยะใบ **และวางทุกช่องทั้ง 2 ขนาดแล้วไม่ทะลุกระดาษ**) · `render_flowers.py` render รูปการ์ด (`public/thumbnails/flower_<modelKey>.v<n>.webp`) และภาพ review
- origin = **ปลายก้านด้านล่าง** ก้านตรงยาว `flower.stemLength` เท่ากันทุกดอก (คำนวณจากระยะคอกรวยถึงฐานหัวดอกที่ใกล้ที่สุด ปลายก้านทุกช่องจึงจบในกรวยเหนือคอ)
- หัวดอกเริ่มที่ y = `stemLength` และต้องอยู่ในทรงกลมรัศมี `headRadius` (กว้างสูงสุด 2 × `headRadius`) สูงไม่เกิน `headHeight` — ใหญ่กว่านี้หัวดอกจะชนกัน (ระยะกลางหัวที่อยู่ช่อเดียวกัน ≥ 1.6 × `headRadius`) หรือชนกระดาษ
- ดอกแต่ละชนิดเล็กกว่าทรงกลมนี้ได้ตามธรรมชาติ แนะนำกว้างราว 70–100% ของ 2 × `headRadius` (เดซี่/ทิวลิปเล็กกว่า กุหลาบ/พีโอนีใกล้ขนาดเต็ม) · (M6.5 รอบ 2–3) ชนิดที่หัวใหญ่กว่าดอกอื่นตั้งที่ `HEAD_SCALE` ใน `bouquet-layout.ts` ที่เดียว (ทานตะวัน × 1.15, ลิลลี่ × 1.1 → `flower.headScale` ใน JSON): build ขยายทรงกลมนำของชนิดนั้น ใบยังใช้ขนาดร่วม และยังตรวจว่าวางทุกช่องไม่ทะลุกระดาษ
- **ก้าน** (M6.5 รอบ 2): ก้านกับคอใต้หัวดอกเป็น tube ปิดหัวท้ายชิ้นเดียว (`kit.stem_tube`) ขนาดและสีเดียวกันตลอด ไม่มีท่อนสีอ่อนหรือรอยต่อ (ก้านปลายเปิดทำให้ normal กลับด้านและ AO มืด) · หัวดอกที่ห่อกลีบ (กุหลาบ พีโอนี คาร์เนชั่น) มีกรวยสีกลีบ (`floor_cone`) ปิดกลาง ไม่ให้เห็นเขียวลอดช่องกลีบ
- **ทรงดอก** (M6.5 รอบ 2, อ้างอิง `docs/design/refs/flowers/{carnation,lily,rose,peony}.png` — เฉพาะรูปทรงและการเรียงกลีบ สีจาก `colorHex`): **กุหลาบ** ดอกตูมกึ่งบาน กลีบโค้งห่อเป็นเกลียวเดียวห่างกันมุมทองคำ แกนกลางกรวยแน่น ขอบกลีบในสูงเท่ากัน ชั้นนอกเปิดเล็กน้อย หัวเอนไปด้านหน้า 0.32 rad ให้เห็นเกลียวจากกล้องในช่อ · **คาร์เนชั่น** พุ่มฟูแน่นกลาง + กลีบชั้นนอก 5 กลีบใหญ่บานเกือบแนวนอน ขอบหยักใหญ่ไม่กี่หยัก หัวกว้าง ≈ 2.8 เท่าของกลีบเลี้ยง (โคนสั้น) · **ลิลลี่** (รอบ 3–4) 6 กลีบเรียวยาว ปลายแหลม ตั้งขึ้นจากคอดอกแล้วโค้งออกและม้วนปลายลงลึก กลีบนอก 3 กลีบในสลับกันแต่ไม่เท่ากัน แต่ละกลีบสุ่มมุมหมุน มุมเอียง ความยาว ความโค้งเล็กน้อย (seed คงที่) กลีบที่หันเข้ากล้องอยู่ระดับเดียวกับกลีบข้าง ๆ กลีบที่ตกต่ำสุดอยู่ด้านหลัง คอดอกปิดด้วยฐานสีกลีบเตี้ย ๆ หลังโคนกลีบ (มองจากกล้องในช่อไม่เห็นช่องโหว่กลางดอก) ไม่มีกลีบตัดทะลุกันนอกคอดอก (build ตรวจ) เกสรเป็นกลุ่มเล็กชี้ขึ้น อับเรณูชิ้นเล็กยาวรี ก้านต่อเข้าโคนดอกตรง ๆ · **พีโอนี** กลีบนอกใหญ่สุดบานกว้าง ชั้นรองเล็กกว่า พุ่มกลางเตี้ยกลมแน่น กว้างกว่าสูง (≈ 2.4 เท่า)
- **ใบของโมเดล Blender** โตจากราวกลางก้าน (`modelLeafBase` = 0.40 / 0.50 × `stemLength`) ยาวเรียว เอนออก ปลายใบสูงไม่เกิน 1/3 `headHeight` เหนือฐานหัว (ไม่ถึงปากถ้วย) ยื่นจากแกนก้านไม่เกิน 1.3 × `headRadius` · ใบของดอก procedural อยู่เฉพาะช่วง `leafZone` (0.03) ใต้หัวดอก

**ใบแซม (`filler_eucalyptus.glb`, `filler_fern.glb`, `filler_dustymiller.glb`)** — `assets/blender/scripts/build_filler.py` → `fillers.blend`
- origin = โคนก้าน แกน +Y ปลายกิ่งที่ y = `filler.length` (0.13) · ใบอยู่เหนือ `filler.leafStart` (0.3 × ความยาว) และห่างแกนไม่เกิน `filler.radius` (0.024) — ค่าอยู่ใน `bouquet-layout.json` (`filler`) และตำแหน่งปลายกิ่งรอบหัวดอก (`fillers` ของแต่ละขนาด) · เว็บเล็งแกนจากคอกรวยไปที่ปลายกิ่งเหมือนก้านดอก
- ยูคาลิปตัสซิลเวอร์ดอลลาร์ (ใบกลมแบน 7 คู่ เล็กลงไปทางปลาย สลับทิศทีละคู่) · เฟิร์น (แกนโค้ง ใบย่อยแหลม 10 คู่ สั้นลงไปทางปลาย) · ดัสตี้มิลเลอร์ (ก้านสั้น ใบหยักแฉกมน 4 ใบแผ่จากโคนเดียว)
- วัสดุ `Leaf` + `Stem` สีคงที่ (`sceneColors.filler` ตั้งซ้ำที่เว็บ) · COLOR_0 = AO · ≤ 600 triangles · ≤ 60KB · faceted ตาม DESIGN.md §7 · `export.py` ส่งออก collection `filler_*` (ตัดท้ายชื่อวัสดุ `Leaf.<kind>` เป็น `Leaf`) · `pnpm models:check` ตรวจครบ

**เมฆ (`cloud.glb`)** — `assets/blender/scripts/build_cloud.py` → `cloud.blend`
- Y-up · origin = กลางแท่นแบนด้านบน (จุดที่ช่อตั้ง) · icosphere หยาบ 6 ลูก (80–320 หน้า) ขนาดไม่เท่ากัน ลูกใหญ่อยู่กลางและจมลงให้ตัดแบนเฉพาะฝาเล็ก ๆ ลูกเล็กโผล่ข้างและหลัง · จุดยอดขยับแบบสุ่ม seed คงที่
- วัสดุ `Cloud` (เว็บตั้งสีจาก `sceneColors.pedestalTop`) · COLOR_0 = AO · ≤ 1,500 triangles · ≤ 80KB · `export.py` + `pnpm models:check` รองรับ · ระหว่างโหลดใช้แท่นเมฆ procedural เดิม

**กระดาษ + โบว์ (`wrap_large.glb`, `wrap_small.glb`)**
- Y-up, origin = ปลายล่างของช่อ, หน่วยเดียวกับ `bouquet-layout.json` (ปาก, คอ/โบว์, แผ่นหลัง ตามค่าในไฟล์)
- วัสดุชื่อ `Paper`, `PaperInner`, `Ribbon` (บังคับ) และ `Stems` (ไม่บังคับ): โค้ดหา 3 ชื่อแรกแล้วตั้งสีตามกระดาษ/โบว์ที่เลือก (`PaperInner` = shade 0.88 ของสีกระดาษ) และ tween สี 300ms แบบเดิม · `Stems` = ปลายก้านในปลายเปิด **สีคงที่** (`sceneColors.foliage`) ไม่เปลี่ยนตามตัวเลือก
- กระดาษแนบเส้น layout: ด้านในกระดาษดันออกนอกผิวด้านในของ layout ไม่เกิน ~5 มม. (รอยยับ/รอยพับที่เหลือเป็นร่องเข้าด้านใน) เว้นแต่รอบหัวดอกที่ต้องเว้นระยะ — ร่องไม่เข้าใกล้หัวดอก
- vertex color (`COLOR_0`) = เงา AO สีเทาที่คูณกับสีวัสดุ (โค้ดเปิด `vertexColors` ให้) → ร่องนุ่มโดยไม่ต้องใช้ SSAO
- โค้ด clone material ต่อ instance (ไม่แก้ material ที่ cache ร่วมกัน)
- ใต้โบว์เป็นแท่งกระดาษห่อ ปลายล่างตัดเฉียง ปิดด้านข้างทั้งหมด ปลายเปิดเล็กน้อยเฉพาะด้านล่าง (ช่องเปิดอยู่ในแนวระดับ มองจากระดับสายตาหรือสูงกว่าจึงไม่เห็นข้างใน) ข้างในมีชั้นกระดาษม้วน + ปลายก้านบาง 2–3 เส้น (`Stems`) ไม่โผล่พ้นขอบ · ก้านดอกจริงเป็นส่วนของโมเดลดอก จบเหนือคอ · หางโบว์ยาวถึงราวกลางแท่ง ห้อยห่างผิวกระดาษ 5–8 มม. · origin = มุมต่ำสุดของปลายแท่ง
- ส่งออกแล้วเพิ่มขนาดนั้นใน `AVAILABLE_WRAP_MODELS`
- พื้นรองในกรวย (`PaperInner`) ที่ `floor_share` = 1/3 ของความสูงปลายล่าง→ขอบปากด้านหลัง (`build_wrap.py`)
- ช่อตั้งบนยอดแบนของเมฆ (ไม่มีช่องว่าง)

**หมายเหตุ blender-mcp**: ปิดตัวเลือก AI generation ที่เสียเงินใน add-on (Hyper3D, Hunyuan3D), ไม่ใช้ API key — ปั้นด้วย Python ใน Blender เท่านั้น

**ขั้นตอน**: Claude Code สั่ง Blender ผ่าน MCP สร้างโมเดลด้วย Python → ถ่ายภาพ viewport ตรวจ → แก้ → บันทึก `.blend` ลง `assets/blender/` → รัน `assets/blender/export.py` ส่งออก glb ทั้งหมด

---

## 8. หน้าเว็บ (prefix `/th` `/en`)

**ลูกค้า**
| Route | หน้าที่ |
|---|---|
| `/` | (M4.2) Hero แบบหน้าเริ่มเกม: ช่อ 3D บนเมฆตรงกลางเป็นจุดเด่น · **(#11) เดสก์ท็อป ≥ 1024px สองคอลัมน์** (DESIGN.md §9): ซ้าย = หัวข้อ คำโปรย ปุ่ม "เริ่มจัดช่อ" + "จัดต่อจากช่อนี้" ชิปกติกา (ชิดซ้าย กลางแนวตั้ง) · ขวา ≈ 56% = ฉากเต็มความสูง hero (อัตราส่วน 3:4–3:2 ช่อสูงเต็มกรอบ ไม่ถูกตัด) + คำบรรยาย/สุ่มช่อใต้ฉาก · ภาพนิ่งเดสก์ท็อป `public/hero/<key>.wide.webp` 1800×1200 (`<picture>` + `object-cover`, `HERO_ONLY=wide pnpm --filter web hero:stills`) · ลูกศรม้วนวาดมือจากปุ่ม "จัดต่อจากช่อนี้" ไปที่ช่อ (`HeroArrow`, `lib/hero/curly-arrow.ts`) · มือถือ/แท็บเล็ตเหมือนเดิมทุก pixel · **(M4.4) ทั้ง hero (หัวข้อถึงชิปกติกา) พอดีจอแรกโดยไม่ต้องเลื่อน ทั้ง th และ en** ที่ 1440×900, 1280×800, 375×812, 390×844: section สูง = จอ − header ข้อความคงขนาด (หัวข้อ `clamp` ตามกว้าง/สูงของจอ 26–44px) ช่อเป็นสี่เหลี่ยมจัตุรัสเท่าที่ความสูง/กว้างที่เหลือให้ (container query) สูงสุด 400/460/520px · ห้ามตัดคำแบบ ellipsis · ข้อความ en สั้นลงให้หัวข้อ 1 บรรทัดและคำโปรย 2 บรรทัดบนเดสก์ท็อปเหมือน th (`SCREENS=1 pnpm --filter web e2e screens -g home` วัดและถ่ายภาพ → `hero-fit.json`) · หัวข้อ + คำโปรย · ปุ่มหลักใหญ่ "เริ่มจัดช่อ" · "จัดต่อจากช่อนี้" (`/builder?hero=<key>` เปิดช่อนั้นแบบเดียวกับเปิด Preset) · "สุ่มช่อ" (ไปช่อถัดไป + อนิเมชันหมุน/เด้งสั้น ๆ) · ชิปกติกา (สูงสุด 6 ดอก · เลือกกระดาษ/โบว์ · ส่งกรุงเทพฯ/ปทุมธานี) · **ช่อคัด 5 แบบ** (`apps/web/lib/hero/bouquets.ts`, slot 2-3-1, เน้นทิวลิป) server สุ่มช่อเริ่มต้น (หน้า regenerate ทุก 5 นาที) แล้วจำใน sessionStorage (`bb_hero_bouquet`) รีโหลดเห็นช่อเดิม · ฉากใช้ชิ้นส่วนเดียวกับ builder (เมฆ กระดาษ ใบแซม แสง เงา) แบบอ่านอย่างเดียว · **Performance**: ภาพนิ่ง WebP (`public/hero/<key>.webp`, `pnpm --filter web hero:stills` render จากฉากจริง ต้องสร้างใหม่ทุกครั้งที่ฉาก/ช่อเปลี่ยน) อยู่ใน HTML · Canvas dynamic import **หลังผู้ใช้โต้ตอบครั้งแรก** (M4.3: pointermove / scroll / touchstart / keydown / wheel แล้วรอจังหวะว่างไม่เกิน 1.2 วินาที · กด/แตะที่ช่อ = โหลดทันที) ก่อนหน้านั้นหน้าเป็นภาพนิ่งล้วน ไม่โหลด three.js · ฉากขึ้นแล้ว cross-fade 500ms ทับภาพนิ่ง (ภาพนิ่งอยู่ใต้ canvas ทึบสีพื้นหน้า มุมกล้องเดียวกัน ฉากเริ่มที่มุมหน้าและเริ่มแกว่งหลังขึ้นแล้ว แอมพลิจูดค่อย ๆ เพิ่มใน 2.5 วินาที ตำแหน่งจึงไม่กระโดด) ไม่โหลดเมื่อไม่มี WebGL / Save-Data · **(M5.3, #7) CLS = 0 ทุกขนาดจอ**: ภาพนิ่งมี width/height + กล่องจัตุรัสตาม container query (กล่องไม่เปลี่ยนแม้ฟอนต์มาช้า) · รีโหลดแล้วช่อของ visit ต่างจากที่ server สุ่ม: สคริปต์ inline เปลี่ยนทั้งภาพนิ่ง **และคำบรรยาย "ช่อตัวอย่าง · …"** ก่อนวาดครั้งแรก (`heroChoiceScript` / `heroCaptionScript`) · ช่องบัญชีบน header (ทุกหน้า + builder) ระหว่างโหลด session จองความกว้างเท่าปุ่มที่จะมาแทน (ปุ่มบัญชีถ้าเคย login — `<html data-session>` จาก `lib/auth/session-hint.ts` ตั้งก่อนวาด — ไม่งั้นปุ่มเข้าสู่ระบบ) และตัวนับ Preset `n/5` ของ builder จองที่ไว้เช่นกัน (`e2e/hero-cls.spec.ts` วัด layout-shift 9 ขนาดจอ th/en) · ภาพนิ่งของช่อที่ server สุ่ม `preload` (fetchPriority high) ใน `<head>` ก่อน stylesheet — สคริปต์ inline ใน `<body>` (session hint, ช่อของ visit) รอ CSS โหลดก่อนทำงาน จึงห้ามขวางการเจอภาพ (LCP ของ Lighthouse มือถือบนเครื่อง dev ออกมาสองโหมด ~3.65 / ~4.25 วิ ทุก build รวม main — เทียบต้องใช้ ≥ 15 รอบ ไม่ใช่ median 5 รอบ) · หมุนเองช้า ๆ แบบแกว่ง ±25° ไป-กลับทุก 14 วินาที (30fps · กระดาษเปิดเฉพาะด้านหน้า หมุนครบรอบจะเห็นด้านหลัง) เฉพาะตอนอยู่บนจอ (IntersectionObserver) และแท็บเปิด นอกนั้นไม่ render · ลากหมุนได้ ±35° (ไม่ซูม ไม่แพน ไม่เอียง) และหยุดหมุนเองระหว่างลาก · dpr ≤ 1.5 · reduced motion ไม่หมุนเอง แต่ยังลากได้ |
| `/login`, `/register` | (M5.2) สมัคร → **ยังไม่ออก session** → `/check-email?email=&next=` (บอกอีเมลที่ส่งไป · หมายเหตุ spam · ปุ่ม "ส่งอีเมลอีกครั้ง" นับถอยหลัง 60 วิ / ตาม 429 · ใช้อีเมลอื่น) · สมัครจาก guest builder ส่ง `next` + ช่อใน sessionStorage ไปกับคำขอ · login บัญชีที่ยังไม่ยืนยัน (รหัสถูก) → กล่อง "ยังไม่ได้ยืนยันอีเมล" + ปุ่มส่งลิงก์ใหม่ · ลิงก์ "ลืมรหัสผ่าน?" ใต้ช่องรหัสผ่าน (พาอีเมลที่พิมพ์ไปด้วย) · `?email=` เติมช่องอีเมล · next = `/invite?token=` → login ส่ง `inviteToken` (ถือว่ายืนยันอีเมลด้วย) |
| `/verify-email?token=` | (M5.2) ลิงก์ในอีเมล: ยืนยัน + login ให้ → เขียนช่อกลับลง sessionStorage ของแท็บนี้ (ถ้ายังไม่มีช่อ) → "ยืนยันอีเมลแล้ว" + ปุ่มไปต่อ (ไปชำระเงินต่อ / กลับไปบันทึกช่อ / …) และพาไปเองใน 2.5 วิถ้ามี `next` (เช่น `/builder?resume=order` → checkout พร้อมช่อเดิม) · หมดอายุ → ปุ่มส่งลิงก์ใหม่ · ใช้แล้ว → "ยืนยันแล้ว เข้าสู่ระบบได้เลย" · เรียก api ครั้งเดียวต่อ token แม้ effect ทำงานซ้ำ |
| `/forgot-password` · `/reset-password?token=` | (M5.2) ตอบข้อความเดียวกันเสมอ ("ถ้ามีบัญชีที่ใช้ … เราส่งลิงก์ไปแล้ว") · ตั้งรหัสใหม่ 2 ช่อง → ทุก session เดิมถูกเพิกถอน ลิงก์ reset อื่นใช้ไม่ได้ ถือว่ายืนยันอีเมลแล้ว → login ในแท็บนี้แล้วไปหน้าแรก · ลิงก์ใช้ไม่ได้ → ปุ่มขอลิงก์ใหม่ |
| `/invite?token=` | (M5.2) คำเชิญ admin: ผู้เชิญ อีเมล หมดอายุ · ยังไม่มีบัญชี → สมัครในหน้านี้ (อีเมลล็อก ถือว่ายืนยันแล้ว) → admin → `/admin` · มีบัญชีแล้ว → "เข้าสู่ระบบเพื่อรับคำเชิญ" (login พร้อมอีเมล) → ปุ่ม "รับคำเชิญ" · login อีเมลอื่นอยู่ → บอกให้ออกจากระบบ · หมดอายุ/ใช้แล้ว/ยกเลิก/ไม่ถูกต้อง แยกข้อความ |
| `/builder` · `/builder?preset=:id` · `/builder?hero=<key>` | ฉาก 3D |
| `/checkout` | (M4.1) **เดสก์ท็อปเห็นครบไม่ต้องเลื่อน** (1440×900 และ 1280×800): ซ้าย = สรุปช่อ (รูป snapshot + รายการกระชับ) + การ์ด "ส่งถึง" (ที่อยู่ + ปุ่มเปลี่ยน/เพิ่ม · วันส่ง dropdown 14 วัน · ช่วงเวลา dropdown) · การ์ดช่อบนเดสก์ท็อป (M4.2): รูป snapshot สี่เหลี่ยมจัตุรัสสูงเท่ารายการ 8 แถว อยู่ซ้าย รายการอยู่ขวา เนื้อการ์ดสูงเท่ารูป · ขวา sticky = ข้อความการ์ด (นับตัวอักษร) → ราคา → ปุ่มชำระ → สิ่งที่ยังขาด/error (สี danger) → หมายเหตุ "เมื่อกดชำระเงิน เราจะจองดอกไว้ให้ 15 นาที" (สีจาง) · มือถือ: รายการดอก 2 แถว + "ดูทั้งหมด (n) ▾" · ปุ่ม "เลือกวันและเวลาจัดส่ง" เปิด bottom sheet (ชิปวัน 14 วัน + 3 ช่วงเวลา + ยืนยัน) · แถบชำระติดล่าง: สิ่งที่ขาดเหนือปุ่มเป็น **บรรทัดเดียว เลื่อนไม่ได้** (M4.2) "ยังขาด: ช่วงเวลาจัดส่ง" / "ยังขาด 2 รายการ" กดแล้วไปช่องแรกที่ขาด · error สต็อก/เซิร์ฟเวอร์แสดงเต็มบนหน้า แถบมีแค่บรรทัดแรก · กดชำระตอนข้อมูลไม่ครบ → รายการสิ่งที่ขาด กดแล้วเลื่อน + focus + ไฮไลต์ช่องนั้น · 409 แจ้งดอกที่ไม่พอ + ปุ่มกลับไปแก้ช่อ · **เขตปิดส่ง (M5.1)**: catalog มีเฉพาะเขตที่เปิด · ที่อยู่หลักในจังหวัดที่ปิดไม่ถูกเลือกให้อัตโนมัติ (การ์ดบอกเหตุผล + ปุ่ม เลือกที่อยู่/เพิ่มที่อยู่) · ที่อยู่ที่เลือกอยู่ในเขตปิด → "ขณะนี้งดจัดส่งใน{จังหวัด}" ใต้การ์ดที่อยู่ + ในรายการสิ่งที่ขาดใต้ปุ่มชำระ (มือถือ: แถบล่าง) พร้อมปุ่ม "เปลี่ยนที่อยู่" (แสดงทันทีไม่ต้องกดชำระก่อน) · ปุ่มชำระไม่ทำอะไร · ตัวเลือกที่อยู่ติดป้าย "งดจัดส่งชั่วคราว" · api ตอบ `409 DELIVERY_ZONE_CLOSED { province }` (เว็บแปลด้วย ICU select) แล้ว refetch catalog |
| `/account/orders` · `/account/orders/:id` | (M4.3 ย้ายจาก `/orders` · `/orders/:id` ซึ่ง redirect 308 มาที่ใหม่ ทั้งแบบมี/ไม่มี locale และคง query ไว้ ลิงก์เก่าในหน้าสำเร็จ/อีเมลจึงยังใช้ได้ · `next.config.ts`) ประวัติเป็นแท็บ "คำสั่งซื้อ" ของบัญชีของฉัน (container และการ์ด cloud แบบเดียวกับหน้าอื่นในบัญชี เดสก์ท็อป 2 การ์ดต่อแถว) การ์ดละ รูปย่อ เลข order สถานะ (M4.4: badge สถานะชิดขวาสุดของแถวเลข order แบบเดียวกับ badge ที่อยู่หลัก ทั้งเดสก์ท็อปและมือถือ) วันส่ง จำนวนดอก ยอด · **ตัวเรียง** (select "เรียงตาม"): ใหม่สุด (ค่าเริ่มต้น) / เก่าสุด / ราคาสูงสุด / ราคาต่ำสุด เรียงที่ api (`GET /me/orders?sort=`) เก็บใน URL `?sort=` (ค่าเริ่มต้นไม่ใส่) · หน้ารายละเอียด `/account/orders/:id` ไม่มีแท็บบัญชี (layout ของตัวเอง) · (M4.1) หน้าจ่ายเงิน/สำเร็จ/หมดเวลา/รายละเอียดใช้ layout เดียวกัน: เดสก์ท็อป ซ้ายรูป snapshot ใหญ่ · ขวา สถานะ + เลข order → (QR + นับถอยหลัง / ข้อความสำเร็จ / หมดเวลา) → วันส่ง · ส่งถึง · (ข้อความการ์ด) · ยอดรวม (รายละเอียดราคาพับได้) → รายการดอกพับ (2 + ดูทั้งหมด) → stepper สถานะแนวนอน · มือถือ รูปขนาดกลางบนสุด แล้วเรียงตามนั้น stepper แนวตั้ง · (M4.2, เดสก์ท็อป) stepper ย้ายขึ้นบนสุดของการ์ดขวา ไม่มี badge สถานะ ใต้ stepper มีบรรทัดเล็ก "เลข order · สั่งเมื่อ …" · expired/cancelled ไม่ใช้ stepper แต่แสดงแถบข้อความสี danger อ่อน ("หมดเวลาชำระเงิน · ดอกถูกคืนแล้ว" / "ชำระเงินไม่สำเร็จ · …") พร้อมปุ่มลองอีกครั้ง + แก้ช่อ · QR mock อยู่กึ่งกลางแนวตั้งของแถวยอดชำระ/ปุ่ม · `/account/orders/:id` หลัง checkout = หน้าจ่ายเงิน (QR mock / Stripe + นับถอยหลัง) → สำเร็จ (ล้างช่อใน builder) / หมดเวลา (ลองใหม่ได้ ช่อเดิมยังอยู่) |
| `/account/profile` | แก้ชื่อ เบอร์ ภาษา เปลี่ยนรหัสผ่าน (เดสก์ท็อป 2 คอลัมน์เท่ากัน: ข้อมูลส่วนตัวซ้าย รหัสผ่านขวา · มือถือ (M4.2): ปุ่ม "เปลี่ยนรหัสผ่าน" เปิดฟอร์มใน bottom sheet ตัวเดียวกับที่เลือกวันส่ง) |
| `/account/addresses` | CRUD ที่อยู่ + ตั้งที่อยู่หลัก · container เดียวกับโปรไฟล์และ Preset (M4.2) เดสก์ท็อป 2 การ์ดต่อแถว |
| `/account/presets` | รายการ Preset (รูปย่อ สถานะ ราคาวันนี้) → เปิดใน builder / **สั่งช่อนี้** (เปิดใน builder แล้วเข้า checkout ทันที, แจ้งดอกที่ข้าม, ส่ง `sourcePresetId`) / เปลี่ยนชื่อ / บันทึกทับ / ลบ |

**ทุกหน้า (M4.1)**: ปุ่มบัญชีมุมขวาบน (รวม builder) → dropdown (มือถือเป็น bottom sheet): คำสั่งซื้อของฉัน / Preset ของฉัน / ที่อยู่จัดส่ง / โปรไฟล์ / ระบบหลังร้าน (admin) / ออกจากระบบ · มือถือมีปุ่ม ← ใน header ทุกหน้ายกเว้นหน้าแรก: มีประวัติในแอป → `router.back()` ไม่มี → หน้าแม่ (`/checkout` → `/builder`, `/account/orders/:id` → `/account/orders`, `/account/*` → `/builder`) · (M4.3) navbar มีแค่ จัดช่อ / Preset — คำสั่งซื้ออยู่ในเมนูบัญชีและแท็บบัญชีของฉัน (โปรไฟล์ / ที่อยู่จัดส่ง / Preset / คำสั่งซื้อ) · builder: ← ไปหน้าแรกเสมอ

**เสียงเอฟเฟกต์ (M5.4)**: สร้างด้วย Web Audio API ในโค้ด (`apps/web/lib/sound/engine.ts` + สูตรเสียงใน `synths.ts`, ไม่มีไฟล์เสียง ไม่มีเพลงพื้นหลัง) · 3 เสียง แต่ละเสียงมีหลาย variant (`SOUND_VARIANTS`) และเล่นตัวที่ตั้งใน `DEFAULT_VARIANT` (เปลี่ยนค่าเริ่มต้น = แก้ค่าเดียวต่อเสียง): "คลิก" (`pop`, ≤ ~120ms: `bubble` / `glass` / `marimba` / `soft-pop` ตัวเดิม) ตอนกดปุ่ม/ลิงก์/ชิป/แท็บ (listener เดียวที่ document ใน layout ร้าน) · โน้ตใสสองตัว (`chime` C6 → G6) ตอนเลือกดอก ลากดอกลงช่อ ย้าย/สลับดอกในช่อ และบันทึก Preset สำเร็จ (การ์ดดอกจึงไม่ป๊อบ: `data-sound="none"`) · "ฉลอง" (`celebrate`, 0.6–1.2s: `sparkle-arpeggio` / `music-box` / `harp-bloom`) ดู §ฉลองด้านล่าง · ระดับเสียง variant ของเสียงเดียวกันห่างกันไม่เกิน 1.5 dB (K-weighted RMS), คลิกเบากว่าโน้ต/ฉลอง 3–8 dB · **หน้าทดลอง `/[locale]/dev/sounds`** (เฉพาะ `next dev`: ไฟล์ `page.dev.tsx` ไม่เป็นหน้าใน production build → 404 และไม่อยู่ใน bundle, `pnpm --filter web check:dev-pages` พิสูจน์บน build จริง) ฟังทุก variant ผ่าน engine จริง ดูระดับเสียงที่วัดได้ และ "ใช้ตัวนี้" เปลี่ยนเสียงทั้งร้านเฉพาะเบราว์เซอร์นั้น (`bb_sound_variant`, ไม่มีผลใน production) ไม่แปลภาษา ไม่ลิงก์จากเมนู · ค่าเริ่มต้น (M5.4 polish): คลิก `bubble` · ฉลอง `music-box` · เปิดเป็นค่าเริ่มต้น ระดับรวมราว 42% (30% เข้า limiter แล้ว +3 dB หลัง limiter ทุกเสียงขึ้นเท่ากัน; กรณีดังสุด 3 เสียงซ้อน peak ยังต่ำกว่า −1 dBFS) · ไม่เล่นตอน hover · เสียงเดียวกันห่างกันอย่างน้อย 70/140/600ms (คลิก/โน้ต/ฉลอง) และดังพร้อมกันได้ไม่เกิน 3 เสียง · AudioContext สร้างตอนเสียงแรก (หลังผู้ใช้กดเท่านั้น) · ปุ่มลำโพงใน header ฝั่งลูกค้า (รวม builder) 44px aria-label "ปิด/เปิดเสียงเอฟเฟกต์" จำค่าใน localStorage `bb_sound` (อ่าน/เขียนไม่ได้ = จำเฉพาะหน้านี้) · ไม่มีเสียงใน `/admin/*` (ไม่ได้ mount + engine ตรวจ path ซ้ำ) · e2e `sound.spec.ts`

**ฉลอง (M5.4)**: เสียงฉลอง + กลีบดอกไม้โปรย (`celebrate()` ใน `apps/web/lib/motion/celebrate.ts`) 3 จังหวะ: (ก) กดปุ่มที่เริ่มช่อใหม่เข้า builder (`StartArrangingLink`: "เริ่มจัดช่อ" หน้าแรก / คำสั่งซื้อว่าง / Preset, "จัดต่อจากช่อนี้", "ไปจัดช่อ" ตอนตะกร้าว่าง, "จัดช่อใหม่" หลังชำระเงิน — ปุ่มนี้ใช้เสียงฉลองแทนเสียงคลิก; ลิงก์ "แก้ช่อ / กลับไปแก้" ยังเป็นลิงก์ปกติ) (ข) api สร้าง order สำเร็จ (ไม่ใช่ตอนกดแล้ว api ตอบ error) (ค) ชำระเงินสำเร็จ · (ข)/(ค) เล่นครั้งเดียวต่อ order ต่อเบราว์เซอร์ (`bb_celebrated` ใน localStorage เก็บ 50 รายการล่าสุด) reload / ย้อนกลับไม่เล่นซ้ำ · กลีบโปรยใน layer ของ locale layout (`CelebrationLayer`) จึงตกต่อข้ามการเปลี่ยนหน้า · ปิดเสียงไว้ = กลีบยังโปรยแต่ไม่มีเสียง · บันทึก Preset สำเร็จ = กลีบ + เสียงเลือกดอก (ไม่ใช้เสียงฉลอง) · e2e `celebrate.spec.ts`

**แอดมิน** (`/admin/*`, ต้องเป็น role admin) — M5 · desktop เป็นหลักแต่ใช้บนมือถือได้ทุกหน้า · token ชุดเดียวกับหน้าร้านแบบแบนกว่า (DESIGN.md §9) · ตัวกรองของรายการอยู่ใน URL (การ์ดแดชบอร์ดลิงก์มาแบบกรองไว้แล้ว)

| Route | หน้าที่ |
|---|---|
| (layout) | sidebar 240px `cloud-2` (แดชบอร์ด, คำสั่งซื้อ, ดอกไม้และสต็อก, กระดาษ/โบว์, ลูกค้า, Preset, ค่าส่ง, ทีม (M5.2)) + ปุ่มกลับไปหน้าร้าน + บัญชี/ภาษา · (M5.1) **iPad เป็นเป้าหลัก**: แนวนอน ≥ 1024px (`desk:`) = sidebar เต็ม · ≥ 768px ที่ไม่ใช่ `desk:` (iPad แนวตั้ง) = rail ไอคอน 76px มี tooltip (hover/โฟกัสคีย์บอร์ด) + ปุ่มบัญชีเปิด sheet · มือถือ < 768px: แถบบน + ปุ่มเมนูเปิด bottom sheet · ตาราง (`DataTable`) เป็น container query: ซ่อนคอลัมน์รองตามความกว้างของตารางเอง (`@max-3xl/4xl/5xl:hidden`, ข้อมูลรองย้ายไปบรรทัดเล็กในคอลัมน์หลัก, ปุ่มแถวย้ายเข้าเมนู ⋯) · ปุ่ม/แถว ≥ 44px · modal ตามคีย์บอร์ดบนจอ (visualViewport: sheet ลอยเหนือคีย์บอร์ด การ์ดขึ้นไปชิดบน) · มือถือ (เน้นดูข้อมูล): แดชบอร์ดยอดวันนี้การ์ดใหญ่ 7/30 วันคู่กัน · รายการ order/ดอกไม้/ลูกค้าเป็นการ์ด · ภาพรีวิว `SCREENS=1 pnpm --filter web e2e screens -g m5.1` · ยังไม่ล็อกอิน → /login · ไม่ใช่ admin → ข้อความ "หน้านี้สำหรับผู้ดูแลร้าน" (api ตรวจ role ทุก request อยู่แล้ว) · ลิงก์ "ระบบหลังร้าน" ในเมนูบัญชีมาที่นี่ |
| `/admin` | Dashboard (ด้านล่าง) |
| `/admin/orders` | ตาราง (มือถือเป็นการ์ด): รูปย่อ เลข order ลูกค้า วัน/ช่วงส่ง จังหวัด ยอด สถานะ · กรองสถานะ (ค่าเริ่มต้นซ่อน `pending_payment`/`expired`) / วันส่ง / จังหวัด / "ต้องคืนเงิน" · ค้นหาเลข order หรืออีเมล · เรียง: **วันส่งใกล้สุดก่อน** (ค่าเริ่มต้น: วันนี้ขึ้นไปเรียงใกล้→ไกล ตามด้วยที่ผ่านมาแล้ว ล่าสุดก่อน) / วันส่งเก่า→ใหม่ / ใหม่→เก่า / สั่งล่าสุด · 20 รายการต่อหน้า |
| `/admin/orders/:id` | รูป snapshot + ปุ่ม "ดูแบบ 3D" (read-only ใช้ slot + bouquet-layout + ชิ้นส่วนฉากเดียวกับ builder โหลดเมื่อกด) · รายการดอกพร้อมล็อตที่ตัด (`lotAllocations`: รับเข้า/สดถึง) · ที่อยู่/ผู้รับ/โทร · ข้อความการ์ด · ลูกค้า · ราคา · การชำระเงิน · timeline (ใคร: ลูกค้า/ระบบชำระเงิน/ระบบ/ชื่อแอดมิน + เหตุผล) · ปุ่มขั้นถัดไป (เริ่มจัดช่อ → ส่งออกแล้ว → ส่งถึงแล้ว ทีละขั้น · M5.1: ทุกครั้งมี dialog ยืนยัน "เปลี่ยนจาก <เดิม> → <ใหม่>") · เมนู ⋯ → "แก้ไขสถานะ" ย้อน 1 ขั้นพร้อมเหตุผล (ไม่ใช่ปุ่มหลัก, กติกา §2) · timeline แสดงรายการย้อนพร้อมเหตุผล · ยกเลิกได้จาก paid/preparing (ยืนยัน + เหตุผล) → คืนดอกเข้าล็อตเดิม + `refundStatus = manual_required` · แถบเตือน "ต้องคืนเงิน" (ยกเลิกหลังจ่าย / จ่ายหลังหมดเวลา) + ปุ่ม "คืนเงินแล้ว" |
| `/admin/orders/:id/print` | ใบจัดช่อ A4 (print stylesheet ซ่อนเมนูและปุ่ม): เลข order วัน/ช่วงส่ง รูป ดอก×จำนวน กระดาษ/โบว์ (สีจริง) ข้อความการ์ด ผู้รับ/ที่อยู่ |
| `/admin/flowers` | คำอธิบาย FIFO + "สต็อกที่ขายได้" ใต้หัวเพจ · ตาราง: ชื่อ th/en สี ราคา/ดอก ขายได้ (พรุ่งนี้) ใกล้หมดอายุ (ดอก · ล็อต) ของเสีย สถานะ · มุมมอง `?view=low` (< `LOW_STOCK_STEMS`) / `expiring` / `waste` / `off` · เพิ่ม/แก้ (ชื่อ th/en, color picker, ราคากรอกเป็นบาท → สตางค์, modelKey จากรายการโมเดลที่มี (Blender + สีที่ใช้โมเดลร่วม; key อื่นได้ตัวแทน), เปิด/ปิดขาย, ลบแบบ soft delete) |
| `/admin/flowers/:id` | ตัวเลข: ขายได้พรุ่งนี้ / เหลือในล็อตที่ยังไม่หมดอายุ / ใกล้หมดอายุ / ค้างในล็อตหมดอายุ · ล็อตเรียง FIFO (ลำดับตัด #1, #2 … เฉพาะล็อตที่ยังขายได้) รับเข้า สดถึง รับมา/เหลือ หมายเหตุ + ประวัติตัดของเสีย ผู้บันทึก · ไฮไลต์ล็อตหมดอายุ (พื้น `cloud-2` ตัวจาง + ป้าย danger) และล็อตที่จะหมดใน `LOT_EXPIRING_SOON_DAYS` = 2 วัน (พื้น salmon อ่อน) · รับล็อตใหม่ (จำนวน, วันรับเข้า = วันนี้, สดถึง = +7, หมายเหตุ) · ตัดของเสีย (จำนวน ≤ ที่เหลือ + เหตุผล มีชิปเหตุผลสำเร็จรูป) · ลบล็อตได้เฉพาะล็อตที่ยังไม่มีดอกออกไปเลย |
| `/admin/options` | กระดาษ / โบว์ แยกกลุ่ม: สี ชื่อ th/en ราคา เปิด/ปิดขาย · ลำดับด้วยปุ่มขึ้น/ลง (= ลำดับใน builder) · ปิดขาย → Preset ที่ใช้ขึ้น "เลิกขาย" (กติกา §0) · ลบถาวรมีคำเตือน |
| `/admin/customers` | ค้นหาชื่อ/อีเมล/เบอร์ · กรองบทบาท/สถานะบัญชี · เรียงสมัครล่าสุด/ก่อน/ยอดซื้อ/จำนวนสั่ง · จำนวน order + ยอดซื้อรวม (paid ขึ้นไป ไม่นับยกเลิก) + วันสมัคร · (M5.2) **ค่าเริ่มต้นแสดงเฉพาะบัญชีที่ยืนยันอีเมลแล้ว** · สถานะบัญชี "รอยืนยันอีเมล" (`?verification=unverified`) แสดงบัญชีที่ยังไม่เปิดลิงก์ ชิป "รอยืนยันอีเมล" + "ลบอัตโนมัติ <วันเวลา>" (= `unverifiedExpiresAt` ของ TTL 7 วัน) ทั้งในรายการและหน้ารายละเอียด |
| `/admin/customers/:id` | ข้อมูล ที่อยู่ order Preset (สถานะ + ราคาวันนี้) · แก้ชื่อ/เบอร์ · ระงับ/เปิดบัญชี (ระงับ = เพิกถอน session ทุกเครื่องทันที ล็อกอินไม่ได้) · ระงับตัวเองไม่ได้ · (M5.2) เจ้าของระบบมีชิป "เจ้าของระบบ" (ในรายการลูกค้าด้วย) และไม่มีปุ่มระงับ (บรรทัดเล็กบอกเหตุผล) · (M5.2) ปุ่ม **"ลบบัญชี"** เห็นเฉพาะเจ้าของระบบ (`viewerIsOwner`) และไม่แสดงกับบัญชี admin (บรรทัดเล็ก: ถอดสิทธิ์ในหน้าทีมก่อน) → dialog บอกสิ่งที่จะถูกลบ (ข้อมูลส่วนตัว ที่อยู่ n Preset n การเข้าสู่ระบบ/ลิงก์) และสิ่งที่คงไว้ (order n รายการ แสดงเป็นลูกค้าที่ลบบัญชีแล้ว) · ต้องพิมพ์อีเมลของบัญชีให้ตรงก่อนปุ่ม "ลบบัญชีถาวร" จะกดได้ · ติด order ค้าง → บอกเลข order ใน dialog · ลบแล้วกลับไปรายการลูกค้า + toast · หน้า order / รายการ order / แดชบอร์ด / ใบจัดช่อ แสดง "ลูกค้าที่ลบบัญชีแล้ว" (ไม่มีลิงก์ ไม่มีอีเมล/เบอร์) · ภาพรีวิว `SCREENS=1 pnpm --filter web e2e screens-m52 -g customers` |
| `/admin/presets` | Preset ทุกบัญชี (แก้ล่าสุดก่อน) กรองตามลูกค้า (`?customerId=`) / ค้นหา · ชื่อ ลูกค้า สีของช่อ สถานะ (ป้ายเดียวกับการ์ดลูกค้า) ราคาวันนี้ · เปลี่ยนชื่อ / ลบ (ยืนยัน) |
| `/admin/team` | (M5.2) แผงผู้ดูแล (ชื่อ อีเมล ป้าย "เจ้าของระบบ" / "คุณ" ผู้ดูแลตั้งแต่ · เชิญโดย / ผู้ดูแลตั้งต้น · ปุ่มถอดสิทธิ์ + dialog ยืนยัน · ตัวเองและเจ้าของระบบไม่มีปุ่ม) + แผงคำเชิญที่รออยู่ (อีเมล ผู้เชิญ หมดอายุ/หมดอายุแล้ว · ส่งใหม่ = ลิงก์ใหม่ + อายุใหม่ · ยกเลิก + ยืนยัน · มือถือรวมเป็นเมนู ⋯) + แผงประวัติ (30 รายการล่าสุด) · ปุ่ม "เชิญผู้ดูแล" → dialog อีเมล + ภาษาของอีเมล · `desk:` 2 คอลัมน์ (ผู้ดูแล/คำเชิญ ซ้าย ประวัติขวา) · iPad แนวตั้ง/มือถือ คอลัมน์เดียว · ถอดแล้วผู้นั้นเสียสิทธิ์ตั้งแต่ request ถัดไป (เว็บ: 403 → อ่าน /me ใหม่ หน้า admin เปลี่ยนเป็น "หน้านี้สำหรับผู้ดูแลร้าน") · ภาพรีวิว `SCREENS=1 pnpm --filter web e2e screens-m52` |
| `/admin/delivery` | การ์ดต่อจังหวัด: ค่าส่ง (บาท) + สวิตช์เปิด/ปิดเขต · ปิดแล้ว catalog ไม่แสดงและ checkout ปฏิเสธ (M5.1: `409 DELIVERY_ZONE_CLOSED { province }`) |

**Dashboard** (`GET /admin/dashboard` คำนวณตอนเรียก ไม่ใช้ cron จึงใช้ได้บนทุก host): ยอดขายวันนี้ / 7 วัน / 30 วัน (order `paid` ขึ้นไป ไม่นับ `cancelled` นับตามวันที่ `payment.paidAt` เวลา Asia/Bangkok) + ลูกค้าใหม่ 7/30 วัน — (M5.4) ตัวเลขวิ่งจาก 0 (`count-up` 900ms, ยอดเงินวิ่งทีละบาทแล้วจบที่ค่าจริงเป็น satang) · **กราฟรายวัน** สลับ 7 / 30 วัน (ปุ่มเดียวเหนือทั้งสองกราฟ ช่วง = `addDays(today, -(n-1))`…today จาก `dates.ts`): ยอดขายรายวัน (เส้น olive 2px + wash 10% วาดจากซ้ายไปขวา) และจำนวน order รายวัน (แท่ง olive ≤ 24px หัวมน 4px โตจากฐานเหลื่อมกัน 12ms) — ทั้งสองมาจาก `salesByDay` (30 วันเวลาไทย ไม่นับ pending_payment/expired/cancelled) · SVG วาดเองเป็นพิกเซลจริง (ตัวอักษรแกน 11px ทุกจอ) ไม่มีไลบรารี · crosshair/tooltip ต่อแท่ง + ตาราง screen reader · ใช้ olive ทั้งสองกราฟ (กราฟละ 1 series; salmon/sky ไม่ผ่าน contrast 3:1 บน cloud) · reduced motion = ค่าสุดท้ายทันที · order แยกตามสถานะ (ทุกสถานะ) · ดอกขายดี top 5 (30 วัน) · สต็อกใกล้หมด (เปิดขาย และขายได้พรุ่งนี้ < 10) · ล็อตที่จะหมดอายุใน 2 วัน · ของเสีย 30 วัน (ดอกที่ค้างในล็อตที่หมดอายุในช่วงนั้น × ราคาวันนี้ + จำนวนที่ตัดของเสียด้วยมือ) · ลูกค้าใหม่ 7/30 วัน (M5.2: เฉพาะบัญชีที่ยืนยันอีเมลแล้ว) · order ที่ต้องคืนเงิน · ทุกการ์ดลิงก์ไปหน้าที่เกี่ยวข้องแบบกรองไว้แล้ว

**Seed (M5.3, #6)** บูตเฉพาะ `SeedModule` (config + database + model ที่ใช้ + `PasswordService` + `StockAllocator`) ไม่บูต `AppModule` จึงต้องการแค่ `MONGODB_URI` + `SEED_*` (ไม่ต้องมี Brevo key / `OWNER_EMAIL`) · **Demo data**: `pnpm --filter api seed -- --demo-orders` (M5.1: **database test เท่านั้น** — ชื่อมีคำว่า test; database อื่น (เช่น dev `bloom-builder-dev`) ต้องใส่ `--confirm-dev-database` ไม่งั้นหยุดก่อน seed อะไร · ครั้งเดียวต่อ database) · ลบด้วย `pnpm --filter api cleanup:demo [-- --dry-run]`: order demo (`BB-…-9nnn`) + order ทุกใบของ `demo-*@bloom-builder.local` ลบทีละใบใน transaction พร้อมคืน `lotAllocations` ของสถานะที่ยังถือดอก (ทุกสถานะยกเว้น cancelled/expired ที่คืนไปแล้ว) แบบ conditional บนสถานะ แล้วลบลูกค้า demo + Preset + session · ไม่รันบน production เพิ่มลูกค้าตัวอย่าง 6 คน (รหัสผ่าน = `SEED_CUSTOMER_PASSWORD`) และ order ~2 รายการ/วัน ย้อนหลัง 30 วันทุกสถานะ (เลข `BB-YYYYMMDD-9nnn`) · order ที่ยังถือดอกตัดสต็อกจากล็อต seed แบบ FIFO ใน transaction · Playwright seed database test ด้วยค่านี้ · review pack: `SCREENS=1 pnpm --filter web e2e screens -g admin`

---

## 9. API (สรุป)

```
POST   /auth/register | /auth/login | /auth/refresh | /auth/logout
# (M5.2) register → 201 { email } ไม่มี session · login ยังไม่ยืนยัน → 403 EMAIL_NOT_VERIFIED { email } (หลังตรวจรหัส) · body login มี inviteToken? ได้
POST   /auth/verify-email { token }          # → AuthResponse + { next, bouquet } + cookie · 400 AUTH_LINK_INVALID { reason: expired|used|unknown, email? }
POST   /auth/verify-email/resend { email, next?, bouquet? }   # 202 { email } เสมอ
POST   /auth/forgot-password { email }       # 202 { email } เสมอ
POST   /auth/reset-password { token, password }   # → AuthResponse (session อื่นถูกเพิกถอน)
POST   /auth/invites/inspect { token }       # { email, invitedByName, expiresAt, accountExists } · 400 INVITE_INVALID { reason: expired|used|revoked|unknown }
POST   /auth/invites/accept { token }        # @Auth() · อีเมลต้องตรง (403 INVITE_EMAIL_MISMATCH { email }) → UserProfile role admin
POST   /auth/invites/register { token, name, password, phone?, locale? }   # 201 AuthResponse · มีบัญชีแล้ว 409 EMAIL_TAKEN
GET    /dev/outbox?to=                       # ลงทะเบียนเฉพาะ NODE_ENV=test (Playwright อ่านลิงก์จากอีเมลในหน่วยความจำ)
# ส่งอีเมล/login/สมัคร เกินกำหนด → 429 RATE_LIMITED { retryAfterSeconds } · ผู้ให้บริการอีเมลล้ม → 502 EMAIL_DELIVERY_FAILED
GET    /me                      PATCH /me            PATCH /me/password
GET/POST/PATCH/DELETE /me/addresses[/:id]            POST /me/addresses/:id/default
GET    /catalog                 # ดอกไม้ + สต็อกที่ขายได้ + options + ค่าส่ง (public)
GET/POST/PATCH/DELETE /me/presets[/:id]              # POST ตอบ 409 PRESET_LIMIT ถ้าครบ 5 · คืน availability ต่อ preset · DELETE 204 · ของคนอื่น = 404
POST   /checkout                # (M5.1) ที่อยู่ในเขตที่ปิด = 409 DELIVERY_ZONE_CLOSED { province }
GET    /me/orders       GET /me/orders/:id   # list = paid ขึ้นไป ?sort=newest|oldest|price_desc|price_asc (zod, ค่าเริ่มต้น newest, ค่าอื่น 400) · :id = ของตัวเองทุกสถานะ (+ payment.qr ระหว่างรอชำระ, M7.1)
POST   /webhooks/stripe         # raw body + signature, idempotent (processedEvents)
POST   /payments/mock/:id/succeed | /fail               # PAYMENT_PROVIDER=mock + non-production เท่านั้น (เจ้าของ order)
GET|POST /payments/mock/:id/scan                         # (M7.1) หน้าทดสอบของ mock (HTML, ไม่ต้อง login) = hostedInstructionsUrl · mock + non-production เท่านั้น
GET    /snapshots/:folder/:file # รูป snapshot บนดิสก์ local (dev, ไม่มี BLOB_READ_WRITE_TOKEN)
# admin (M5) — ทุกตัว @Auth('admin'): ไม่มี token 401 · customer 403 FORBIDDEN (e2e ทุกกลุ่ม) · schema ใน packages/shared/src/admin.ts
GET    /admin/dashboard
GET    /admin/flowers           # + stock: sellableTomorrow, expiringSoonQty/Lots, expiredLeftoverQty, nextExpiry
POST/GET/PATCH/DELETE /admin/flowers[/:id]                        # DELETE = soft delete
GET/POST/PATCH/DELETE /admin/flowers/:id/lots[/:lotId]            # DELETE เฉพาะล็อตที่ยังไม่มีดอกออก (LOT_IN_USE)
POST   /admin/flowers/:id/lots/:lotId/adjustments { qty, reason }  # ตัดของเสีย · เกินที่เหลือ = 409 LOT_ADJUST_EXCEEDS_REMAINING
GET/POST/PATCH/DELETE /admin/options[/:id]   POST /admin/options/reorder { type, ids }   # ids ครบทุกตัวของ type (OPTION_REORDER_MISMATCH)
GET    /admin/orders?status&deliveryDate&province&q&needsRefund&customerId&sort&page   # { items, total, page, pageSize=20 }
GET    /admin/orders/:id
PATCH  /admin/orders/:id/revert { from, reason }   # (M5.1) ย้อน 1 ขั้น (ห้ามไป pending_payment, ห้ามจาก cancelled/expired = 400 ORDER_TRANSITION_INVALID) · conditional บน `from` (409 ORDER_STATUS_CONFLICT { current }) · entry type: revert
PATCH  /admin/orders/:id/status { status, from, reason? }  # ทีละขั้น / ยกเลิกจาก paid|preparing (reason บังคับ) · transaction + conditional update บน `from` (กดซ้อน = 409 ORDER_STATUS_CONFLICT { current }) · ข้ามขั้น = 400 ORDER_TRANSITION_INVALID · ยกเลิกคืนดอกเข้าล็อตเดิม
PATCH  /admin/orders/:id/refund { refundStatus: 'refunded' } # 409 ORDER_REFUND_NOT_REQUIRED ถ้าไม่มีเงินต้องคืน
GET    /admin/customers?q&role&disabled&verification&sort&page   GET /admin/customers/:id   # (M5.2) verification=verified (ค่าเริ่มต้น)|unverified · แต่ละแถวมี emailVerified + autoDeleteAt
PATCH  /admin/customers/:id { name?, phone?, isDisabled? }  # ระงับ = เพิกถอน session ทั้งหมด · ระงับตัวเอง 400 ADMIN_SELF_DISABLE · ระงับเจ้าของระบบ 403 OWNER_PROTECTED · รายการ/รายละเอียดมี isOwner · รายละเอียดมี viewerIsOwner
DELETE /admin/customers/:id                   # (M5.2) เจ้าของระบบเท่านั้น → { ordersKept } · 403 OWNER_ONLY / OWNER_PROTECTED / ACCOUNT_IS_ADMIN · 409 ACCOUNT_HAS_OPEN_ORDERS { orders } · order ของบัญชีที่ลบ: customer = { id, name: '', email: '', deleted: true }
GET    /admin/presets?customerId&q&page   PATCH /admin/presets/:id { name }   DELETE /admin/presets/:id
GET/POST/PATCH/DELETE /admin/delivery-zones[/:id]
GET    /admin/team                           # (M5.2) { members (+ isOwner), invites (เปิดอยู่ ทั้งที่หมดอายุแล้ว), events }
POST   /admin/team/invites { email, locale } # มีคำเชิญเปิดอยู่ = ยกเลิกอันเก่าแล้วส่งใหม่ · admin อยู่แล้ว 409 INVITE_ALREADY_ADMIN · อีเมลเจ้าของระบบ 403 OWNER_PROTECTED
POST   /admin/team/invites/:id/resend   DELETE /admin/team/invites/:id   # ไม่ใช่คำเชิญที่เปิดอยู่ = 404
DELETE /admin/team/members/:id               # 400 ADMIN_SELF_REMOVE · 403 OWNER_PROTECTED · 409 ADMIN_LAST
```
- Auth: access token อายุสั้น + refresh token ใน httpOnly cookie, hash รหัสผ่านด้วย argon2 · refresh หมุน token ทุกครั้ง ใช้ token เก่าซ้ำ = เพิกถอน session · **(M5.3, #4) ช่วงผ่อนผัน 10 วินาที** (`REFRESH_REUSE_GRACE_SECONDS`): token ที่เพิ่งถูกหมุนใช้ซ้ำได้ **ครั้งเดียว** ได้ token ใหม่ตัวเดิมกลับไป (jti ถัดไปคำนวณจาก HMAC ของ jti เดิม) — reload ที่ตัดคำตอบ refresh กลางทาง หรือสองคำขอชนกัน จึงไม่ logout · ครั้งที่สอง / เก่ากว่าหนึ่งรอบ / หลังหมดช่วง = เพิกถอนเหมือนเดิม · เว็บ refresh ทีละคำขอ (in-flight เดียวในแท็บ + Web Lock ข้ามแท็บ, `lib/auth/refresh-coordinator.ts`)
- Error format เดียวกันทุก endpoint: `{ code, message, details? }` (`code` ใช้แปลข้อความ th/en ฝั่ง web)

---

## 10. Milestones และการแบ่ง Agent

| # | งาน | วิธีทำ | สถานะ |
|---|---|---|---|
| M0 | Monorepo, shared package, docker Mongo replica set (เลิกใช้แล้ว → Atlas), ESLint/Prettier, CLAUDE.md | session เดียว | ✅ เสร็จ |
| M1 | Auth, users/addresses, flowers/lots/options, catalog, pricing, **API contract ครบใน shared** | session เดียว | ✅ เสร็จ |
| M2 | Web shell: i18n, layout mobile-first, auth pages, profile, addresses | ── แยกทีมได้ ── | ✅ เสร็จ |
| M3 | 3D Builder (placeholder ก่อน) + presets | ทีม 3D | ✅ เสร็จ (preset ใน M3.4) |
| M3.1 | ปรับ builder ตามการทดสอบจริง: ช่องวางตายตัว + สลับ, กรวยกระดาษ 2 ขนาด, กล้องแยกตามจอ, ช่อลอย, total bar | ทีม 3D | ✅ เสร็จ |
| M3.2 | แก้จากการทดสอบ M3.1: หัวดอกในปากกระดาษ + ก้านยาวจาก layout, wrap registry (.glb + procedural fallback), `bouquet-layout.json` ให้ Blender, แสงนุ่ม, ตัวนับก้านแบบแคปซูล, layout ตามแนวจอ | ทีม 3D | ✅ เสร็จ |
| M3.3 | ตัวนับก้านแถวเดียวกับปุ่มเครื่องมือ, ตัด layout แท็บเล็ต (iPad แนวตั้งใช้ layout มือถือ), แสงหลัก + แสงรองให้เห็นมิติ | ทีม 3D | ✅ เสร็จ |
| M3.4 | Presets: `/me/presets` (CRUD, ครบ 5 = 409, สถานะดอกหมด/เลิกขาย + ราคาวันนี้), บันทึก + chip ใน builder, แท็บ Preset, /account/presets, ช่อค้างใน sessionStorage, Playwright flow | API + Web | ✅ เสร็จ (merge แล้ว) |
| M4 | Checkout + Stripe/mock + FIFO allocation + orders + snapshot + cron หมดเวลา + สั่งจาก Preset · `pnpm --filter api cleanup:e2e` | ทีม API + Web | ✅ เสร็จ (merge แล้ว — รวม M4.1–M4.5) |
| M4.1 | UI polish หลังรีวิว M4: ปุ่มบันทึก Preset รวม n/5, การ์ด Preset 3 บรรทัด, checkout ไม่ต้องเลื่อนบนเดสก์ท็อป + bottom sheet วันเวลาบนมือถือ, หน้า order 2 ฝั่ง + stepper, เมนูบัญชี, ปุ่ม ←, โปรไฟล์ 2 คอลัมน์, snapshot WebP บน Vercel Blob | ทีม Web + API | ✅ เสร็จ (merge แล้ว) |
| M4.2 | แก้หลังรีวิว M4.1 (การ์ดช่อ checkout, QR, stepper บนสุด + แถบ expired, ที่อยู่ container เดียวกัน, รหัสผ่านใน sheet, ปุ่ม Preset, ลูกศรแถวการ์ด, แถบสิ่งที่ขาด 1 บรรทัด) + Hero 3D หน้าแรก | ทีม Web | ✅ เสร็จ (merge แล้ว) |
| M5 | Admin ทั้งหมด + dashboard: layout/sidebar, ดอกไม้+ล็อต (ตัดของเสีย), กระดาษ/โบว์ (เรียงลำดับ), คำสั่งซื้อ (สถานะทีละขั้น, ยกเลิกคืนสต็อก, ป้ายคืนเงิน, 3D read-only, ใบจัดช่อ), ลูกค้า (ระงับ), Preset, ค่าส่ง, dashboard, `seed --demo-orders` | ทีม API + Admin | ✅ เสร็จ (merge แล้ว) |
| M5.1 | แก้หลังรีวิว M5: dialog ยืนยันทุกการเปลี่ยนสถานะ + "แก้ไขสถานะ" ย้อน 1 ขั้น (ลูกค้าไม่เห็น revert), เขตปิดส่งใน checkout (`DELIVERY_ZONE_CLOSED`), admin responsive (iPad rail/sidebar, คอลัมน์ตามความกว้าง, การ์ดบนมือถือ, modal ตามคีย์บอร์ด), guest builder + sheet ชวน login แล้วทำ action ต่อ, ลบ demo order ใน dev + `cleanup:demo` + `--demo-orders` เฉพาะ DB test | ทีม API + Web + Admin | ✅ เสร็จ (merge แล้ว) |
| M5.2 | ยืนยันอีเมลก่อน login (guest builder กลับมาพร้อมช่อเดิม) + ลืมรหัสผ่าน + เชิญ admin (`/admin/team`) ทางอีเมล (Brevo) + เจ้าของระบบถาวร (`OWNER_EMAIL`) + เจ้าของระบบลบบัญชีลูกค้า (order คงไว้) + หน้าลูกค้ากรองบัญชีที่รอยืนยันอีเมล + rate limit ใน MongoDB + ย้าย dev DB เป็น `bloom-builder-dev` (`db:copy`) | ทีม API + Web + Admin | ✅ เสร็จ (merge แล้ว) |
| M5.4 | Polish + แบรนด์: ชื่อร้าน **manydokk** (`BRAND_NAME`) ทุกจุดที่ลูกค้าเห็น, motion tokens (กดยุบ, วงแหวนหายใจ, ช่อเด้ง, ราคาไหล, กลีบโปรย), เสียงเอฟเฟกต์ Web Audio + ปุ่มลำโพง, dashboard ตัวเลขวิ่ง + กราฟยอดขาย/order รายวัน 7/30 วัน | ทีม Web + Admin | ✅ เสร็จ (merge แล้ว) |
| M6 | โมเดลดอกไม้ + กระดาษ/โบว์ (wrap) จริงใน Blender ตาม `bouquet-layout.json` | ทีม Assets (เครื่องที่เปิด Blender, agent เดียว) | ✅ wrap 2 ขนาด + ใบแซม 3 ชนิด + เมฆ + ดอกทุกชนิด (M6.3 ทิวลิป, M6.5 ที่เหลือ) |
| M6.4 | Scene polish: review pack (`pnpm shots`), แสง studio + Neutral tone mapping, ใบแซมแทนใบไม้ประดับ, กระดาษ/โบว์ faceted · รอบ 2: ช่อใหญ่ 2-3-1, เงา real-time ในช่อ, เมฆ `cloud.glb` + เงาพื้น, พื้นรองต่ำลง, โบว์เขียว, seed ใบแซมต่อช่อง | ทีม 3D + Assets | ✅ เสร็จ (merge แล้ว) |
| M6.5 | โมเดล 3D ทุกดอก + ดอกใหม่ (Blender ผ่าน blender-mcp): ดอกใหม่ 4 ชนิดใน catalog (กุหลาบขาว ทานตะวัน คาร์เนชั่น ยิปโซ, ราคา/สีใน `docs/catalog-sources.md`), โมเดล 8 ชนิด + ไฟล์มี version, โหลดเฉพาะดอกที่ใช้, รูปการ์ดจากโมเดล, hero ใหม่ · รอบ 2: คาร์เนชั่น/ลิลลี่/กุหลาบ/พีโอนีตามรูปอ้างอิง, ทานตะวัน × 1.15 (`HEAD_SCALE`), ก้านชิ้นเดียวทุกดอก (ทุกไฟล์ v2) · รอบ 3: ลิลลี่กลีบยาวขึ้น ไม่สมมาตร หัว × 1.1 · รอบ 4: ลิลลี่กลีบหน้าไม่ตก คอดอกปิด (`flower_lily.v4`) | ทีม Assets | ✅ เสร็จ (merge แล้ว) |
| M5.3 | Clean code + แก้ปัญหาค้างก่อน deploy: refresh grace (#4), Playwright หลาย worker (#5, #10), seed ไม่ต้องมี Brevo (#6), CLS = 0 (#7), ลบบัญชีพร้อม checkout (#8), prefetch หลังฉากวาด, component กลางใน `components/ui`, แยกไฟล์ยาว, ตัดคอมเมนต์ "ทำอะไร" · hero เดสก์ท็อป (#11) | session เดียว | ✅ เสร็จ (merge แล้ว) |
| M7 | Seed data, Playwright e2e, deploy, README + บัญชี demo · **ช่วง 1** (`feat/m7-deploy`): เตรียม Vercel 2 โปรเจกต์ (api serverless, web proxy `/api` + cookie first-party), lazy release + `/internal/expire-reservations`, `seed:prod`, env production เข้มงวด, `docs/DEPLOY.md` | session เดียว | 🟡 ช่วง 1 รอรีวิว (ยังไม่ deploy จริง) |

**ลำดับต่อจากนี้**: M7 deploy + Stripe (#3)

กติกาการแยกทีม: แต่ละทีมแก้ได้เฉพาะโฟลเดอร์ของตัวเอง · ถ้าต้องเปลี่ยน `packages/shared` ให้แจ้ง lead ก่อน · ใช้ git worktree / branch แยก

---

## 11. Deploy & Environment

| ส่วน | ที่ | หมายเหตุ |
|---|---|---|
| web | Vercel | |
| api | Vercel (โปรเจกต์ที่ 2, M7) | NestJS เป็น Vercel Function (`apps/api/api/index.mjs` → `dist/serverless/index.mjs`, ES module: Nest app + pool Mongo ใช้ซ้ำข้าม invocation) · region `sin1` · webhook Stripe เรียก api ตรง · ไม่มี cron ในตัว → lazy release + cron-job.org (§3) · `NODEJS_HELPERS=0` (raw body ของ webhook) |
| db | MongoDB Atlas | ใช้ทั้ง dev และ prod · cluster เดียว แยก database ต่อ environment · รองรับ transaction |
| รูป | Vercel Blob | snapshot ช่อ (store แบบ public) · Hobby: advanced ops 2,000/เดือน → 1 ครั้งต่อ checkout |
| อีเมล | Brevo (transactional API) | (M5.2) ใช้ทั้ง dev และ production (dev ส่งอีเมลจริงเข้ากล่องจริง นับรวมโควตาเดียวกัน) · **แผนฟรี 300 ฉบับ/วัน** (รวมทุกชนิด ไม่สะสมข้ามวัน ไม่จำกัดเวลา ไม่ต้องใช้บัตร) — ตรวจ 24 พ.ย. 2026 จาก [Brevo Help: About Brevo's pricing plans](https://help.brevo.com/hc/en-us/articles/208589409-About-Brevo-s-pricing-plans) · เกินแล้ว transactional ค้างคิว retry ได้ราว 1,000 ฉบับ ที่เหลือไม่ถูกส่ง · ผู้ส่ง = Gmail ที่ยืนยันใน Brevo (ไม่มีโดเมนของตัวเอง ไม่มี SPF/DKIM ของโดเมนเรา → อีเมลอาจเข้า spam) · rate limit ต่ออีเมล (1/นาที 5/ชม.) กันโควตาหมด |

```
# api — Atlas, database ตาม environment (dev: bloom-builder-dev · prod: bloom-builder-prod)
MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/bloom-builder-dev?retryWrites=true&w=majority
JWT_ACCESS_SECRET=          JWT_REFRESH_SECRET=
STRIPE_SECRET_KEY=sk_test_  STRIPE_WEBHOOK_SECRET=whsec_
PAYMENT_PROVIDER=stripe|mock     # mock = dev เท่านั้น
BLOB_READ_WRITE_TOKEN=vercel_blob_rw_   # บังคับใน production (ว่าง = ดิสก์ local ตอน dev)
WEB_ORIGIN=https://...           # หลาย origin คั่นด้วย , ได้ · (M5.2) ลิงก์ในอีเมลใช้ Origin ของคำขอถ้าอยู่ในรายการนี้ (dev:lan บนมือถือได้ลิงก์ที่เปิดบนมือถือได้) ไม่งั้นใช้ตัวแรก
BREVO_API_KEY=xkeysib-...        EMAIL_FROM=<gmail ที่ยืนยันใน Brevo>   # ชื่อผู้ส่ง = BRAND_NAME (shared) ไม่มี env
                                 # (M5.2) Brevo เป็นตัวส่งเดียวทั้ง dev และ production · ขาด BREVO_API_KEY/EMAIL_FROM = api ไม่ยอมเริ่ม (บอกว่าขาดตัวไหน)
                                 # NODE_ENV=test (jest, Playwright) เท่านั้นที่ใช้ TestOutbox ในหน่วยความจำแทน (ไม่ส่งจริง ไม่พิมพ์ลง terminal) + GET /dev/outbox · เลือกผ่าน env อื่นไม่ได้
OWNER_EMAIL=                     # (M5.2) บังคับ (ยกเว้น NODE_ENV=test) · บัญชีนี้เป็น admin ถาวร (§2 อีเมลและทีม)
RATE_LIMITS=on                   # off ได้เฉพาะเทส (Playwright api, jest) · production ห้าม off
WEB_PROXY_PATH=/api              # (M7) web proxy api ที่ path นี้ → cookie bb_refresh: Secure, SameSite=Lax, Path=/api/auth · ว่าง (dev) = เรียกตรง, Path=/auth
PROXY_SECRET=                    # (M7) ค่าเดียวกับของ web · เชื่อ x-bb-client-ip (IP ลูกค้าจาก proxy) เฉพาะเมื่อ x-bb-proxy-secret ตรง
CRON_SECRET=                     # (M7) Authorization: Bearer ของ POST /internal/expire-reservations · ว่าง = 404
# web
NEXT_PUBLIC_API_URL=             # dev: http://localhost:4000 · production: /api
API_ORIGIN=                      # (M7) production: URL ของ api (proxy.ts อ่านตอน runtime) · ว่าง = /api/* ตอบ 404
PROXY_SECRET=                    # (M7) ค่าเดียวกับ api
```

**production (M7)**: api ไม่บูตถ้าขาดค่าใดค่าหนึ่ง (บอกทุกตัวในข้อความเดียว): `CRON_SECRET`, `PROXY_SECRET`, `WEB_PROXY_PATH`, `WEB_ORIGIN` แบบ https, `MONGODB_URI` ที่ชื่อ database ลงท้าย `-prod`, Stripe 2 key (ปฏิเสธ `mock`), `BLOB_READ_WRITE_TOKEN`, Brevo (`xkeysib-`) + `EMAIL_FROM`, `OWNER_EMAIL`, และ `NODEJS_HELPERS=0` เมื่อรันบน Vercel · secret ทุกตัวต้อง ≥ 32 ตัว ไม่ใช่ค่า dev/placeholder ดูสุ่ม (ตัวอักษรต่างกัน ≥ 12) และไม่ซ้ำกัน · รายชื่อ env ของแต่ละโปรเจกต์ + checklist อยู่ใน `docs/DEPLOY.md`

**ย้าย database (M5.2)**: `pnpm --filter api db:copy -- --from=<db> --to=<db>` (`src/scripts/db-copy.ts`) คัดลอกทุก collection + index + view ไปยัง database ที่ยังว่างบน cluster เดียวกับ `MONGODB_URI` แล้วเทียบจำนวนเอกสารและชื่อ index ทุก collection · ต้นทางอ่านอย่างเดียว ไม่ลบ · ปลายทางมีเอกสารอยู่แล้ว = หยุดก่อนเขียน · ไม่เขียนลง database ที่ชื่อมี prod · ใช้ย้าย dev จาก `bloom-builder` → `bloom-builder-dev` (database เดิมยังเก็บไว้จนกว่าจะสั่งลบ)

**ทดสอบบนโทรศัพท์ (M4.3)**: `pnpm dev:lan` (`scripts/dev-lan.mjs`) หา IP ของเครื่องใน Wi-Fi เอง (ข้าม adapter เสมือน WSL/Hyper-V/VPN · เลือกเองด้วย `LAN_IP=`) แล้วรัน `pnpm dev` ตัวเดิมพร้อม env (ไม่แก้ไฟล์ .env — env ของ process ชนะ .env): `NEXT_PUBLIC_API_SAME_HOST_PORT=4000` (เว็บเรียก api ที่ host เดียวกับหน้าที่เปิด → cookie refresh เป็น same-site ทั้งบนโทรศัพท์และ localhost) · `WEB_ORIGIN=http://localhost:3000,http://<IP>:3000` (CORS) · `DEV_ALLOWED_ORIGINS=<IP>` (`allowedDevOrigins` ของ Next) — turbo ส่งตัวแปรเหล่านี้ผ่าน `passThroughEnv` ของ task dev · พิมพ์ URL สำหรับโทรศัพท์ตอนเริ่มและอีกครั้งเมื่อ api พร้อม · `pnpm dev` แบบเดิมไม่เปลี่ยน

**ทดสอบความเร็วจริงบนโทรศัพท์ (M4.3)**: `pnpm preview:lan` (`scripts/preview-lan.mjs`, ใช้ `scripts/lan.mjs` ร่วมกับ dev:lan — หา IP และ env ชุดเดียวกัน) → `pnpm build` (turbo: shared → web `next build` + api `nest build`) พร้อม env LAN แล้ว start web (`next start`) + api (`node dist/main`) คู่กัน · `NEXT_PUBLIC_API_SAME_HOST_PORT` และ `NEXT_PUBLIC_API_URL` ถูกฝังใน bundle ตอน build จึงอยู่ใน `env` ของ task build ใน `turbo.json` (hash ต่างกัน: `pnpm build` ปกติไม่ใช้ cache ของ preview และกลับกัน · build ซ้ำโดยไม่แก้โค้ด = cache hit ไม่กี่วินาที) · api ใช้ `NODE_ENV` จาก `apps/api/.env` (development: cookie ไม่ Secure บน http, mock payment ใช้ได้) ส่วน web รันแบบ production · พอร์ต 3000/4000 เหมือน dev — ถ้าพอร์ตไม่ว่างจะหยุดพร้อมบอกวิธีแก้ · รันคู่กับ `pnpm dev` ได้ด้วย `PREVIEW_WEB_PORT=3100 PREVIEW_API_PORT=4100` · ฝั่งใดฝั่งหนึ่งตาย อีกฝั่งหยุดตาม (Windows: `taskkill /T` ทั้ง process tree)

**Seed**: ดอกไม้ 12 ชนิด + ล็อตหลายวันที่ (มีทั้งใกล้หมดอายุและหมดแล้ว — ลิลลี่ตั้งใจให้หมด), กระดาษ 8 สี, โบว์ 7 สี, เขตส่ง 2 จังหวัด, admin 1 บัญชี, ลูกค้า demo 1 บัญชี (ไม่มี Preset) · order ตัวอย่างมาจาก `--demo-orders`

**Seed production (M7)**: `MONGODB_URI=<prod uri> pnpm --filter api seed:prod -- --confirm-production` (`src/seed/production-seed.ts`) ใส่เฉพาะ catalog ชุดเดียวกับ seed (ดอก + ล็อตของ seed, กระดาษ, โบว์, เขตส่ง) ผ่าน `seedCatalog` · **ไม่สร้างบัญชี admin/ลูกค้าตัวอย่าง ไม่มี demo order** (เจ้าของสมัครด้วย `OWNER_EMAIL` แล้วได้ admin เอง) · ปฏิเสธก่อนเขียนเอกสารใด ๆ ถ้าชื่อ DB ไม่ลงท้าย `-prod` หรือไม่ได้ส่ง `--confirm-production` · ไม่รับ `--demo-orders` / `--reset-catalog` · รันซ้ำไม่เพิ่มอะไร · ล็อตนับจากวันที่รัน (ล็อตใหม่หมดอายุ +7 วัน) หลังจากนั้นเติมล็อตในหลังร้าน (`restock` ไม่รันบน production)

**ล็อตของ seed และ restock (M4.4)**: seed นับวันที่ของล็อตจากวันที่รัน (Asia/Bangkok) · ทุกดอกที่ขายได้ (ยกเว้นลิลลี่ที่ตั้งใจให้หมด) มี **ล็อตเก่า** (รับเข้า 2 วันก่อน หมดอายุ +3 วัน) + **ล็อตใหม่** (รับเข้าวันนี้ หมดอายุ +7 วัน) ให้เห็น FIFO ข้ามล็อต และล็อตที่หมดอายุเมื่อวานแต่ยังเหลือดอก (ต้องไม่ถูกขาย) · ล็อตเขียนตอน insert ครั้งแรกเท่านั้น DB ที่ seed ไว้นานแล้วจึงใช้ `pnpm --filter api restock` เติมแทน: **dev/test เท่านั้น** (ไม่รันเมื่อ `NODE_ENV=production` หรือชื่อ DB มีคำว่า prod) · ดอกที่ seed เป็นเจ้าของ (ยกเว้นลิลลี่ ดอกที่ถูกลบหรือปิดขาย) ที่มีดอกซึ่งยังขายได้ในวัน `--until` (ค่าเริ่มต้น วันนี้ +7) น้อยกว่า `--qty` (ค่าเริ่มต้น 30) ได้ล็อตใหม่ 1 ล็อต (รับเข้าตอนนี้ หมดอายุวัน `--until`, note `[restock] <slug> <วันที่>`) เท่าส่วนที่ขาด · ถ้ายังพอจะไม่เติม รันซ้ำจึงไม่เพิ่มอะไร · ไม่แก้ล็อตเดิม · พิมพ์ตารางคงเหลือต่อดอก (ขายได้ในวัน until / ขายได้พรุ่งนี้)
