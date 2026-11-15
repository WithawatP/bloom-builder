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
| Preset ที่มีดอกหมด | ดอกนั้นใน 3D เป็นสีเทาจาง + หน้าสรุปราคาขึ้น Sold Out ที่ชื่อดอก + สั่งไม่ได้จนกว่าจะเอาออก |
| Snapshot | เก็บ snapshot ช่อ (ข้อมูล + รูป) เป็นของจริงเมื่อ **ชำระเงินสำเร็จแล้วเท่านั้น** |
| ประวัติคำสั่งซื้อ | มี แสดงเฉพาะ order ที่จ่ายแล้ว |
| จัดส่ง | **กรุงเทพฯ และปทุมธานี** เท่านั้น เลือกวัน + ช่วงเวลา, ผู้รับคนละคนได้, มีข้อความการ์ด |
| ที่อยู่ | dropdown จังหวัด/เขต-อำเภอ/แขวง-ตำบล/รหัสไปรษณีย์, หลายที่อยู่, มีที่อยู่หลัก |
| Auth | Email/Password (เผื่อ LINE Login ในอนาคต) ไม่มี guest |
| Role | `customer`, `admin` |
| Payment | Stripe **test mode จริง** + webhook, มีโหมด mock สำรอง |
| 3D | ลูกค้าหมุน/ซูม/ลากจัดดอกได้, ต้องมีรูป snapshot ใน order + admin |
| Deploy | Vercel (web) + Railway/Render (api) + MongoDB Atlas |
| ภาษา | ไทย + อังกฤษ |
| 3D assets | สร้างใน **Blender ผ่าน blender-mcp** (ฟรี) |

### สมมติฐานที่ใช้ไปก่อน (แก้ได้)
- **A1** "6 ดอก" = 6 ก้านรวมกัน (ดอกชนิดเดียวกันซ้ำได้)
- **A2** กระดาษและโบว์ **ไม่ตัดสต็อก** (ถือว่ามีเสมอ) — admin เปิด/ปิดการขายได้
- **A3** Preset ครบ 5 แล้วกดเซฟ → ขึ้น modal ให้เลือกว่าจะ **แทนที่อันไหน** (ไม่ลบเองอัตโนมัติ)
- **A4** กล้องแบบ "ไดโอรามามองด้านเดียว" (แรงบันดาลใจ Little Nightmares) แต่ **หมุนได้จำกัด** ±25° และซูมได้ — รวมสองความต้องการ "หมุน/ซูมได้" กับ "ล็อกมุมมอง" เข้าด้วยกัน และทำให้การลากดอกง่ายขึ้นมาก
- **A5** ดอกที่เพิ่มเข้าช่อ ลงตำแหน่ง **สุ่มภายในโซนช่อ** (ไม่ใช่ slot ตายตัว) แล้วลูกค้าลากปรับเองได้
- **A6** เริ่ม MVP ด้วยดอกไม้ **6–8 ชนิด** (จำนวนจริงไม่กระทบ schema)
- **A7** ค่าส่งตั้งรายจังหวัด admin แก้ได้ (ค่าเริ่มต้น placeholder)

### ยังเปิดอยู่
- [ ] รายชื่อดอกไม้ชนิดแรก + สีหลักของแต่ละดอก
- [ ] ชื่อแบรนด์/โลโก้ (ตอนนี้ใช้ชื่อชั่วคราว "Bloom Builder")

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
├─ docker-compose.yml   # MongoDB แบบ replica set (จำเป็นสำหรับ transaction)
├─ CLAUDE.md
└─ turbo.json / pnpm-workspace.yaml
```

| ชั้น | เครื่องมือ |
|---|---|
| Monorepo | pnpm workspaces + Turborepo |
| Web | Next.js, Tailwind CSS, next-intl (th/en), TanStack Query, Zustand (state ของ builder), react-hook-form + zod |
| 3D | three.js, @react-three/fiber, @react-three/drei, GSAP (animation เด้ง) |
| API | NestJS, Mongoose, Passport-JWT, class-validator, @nestjs/schedule (cron), Stripe Node SDK |
| DB | MongoDB (Atlas ตอน deploy; local ใช้ docker replica set) |
| รูป snapshot | Cloudinary (free tier) — สำรอง: MongoDB GridFS |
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
  isDisabled: boolean, createdAt, updatedAt
}
```
- ที่อยู่ embed ไว้ใน user (จำนวนน้อย อ่านพร้อมกันเสมอ) — ต้องมี `isDefault` แค่ 1 อันเสมอ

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
  receivedAt, expiresAt, note?, createdBy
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
  stems: [{ flowerId, position: {x,y,z}, rotation: {x,y,z}, scale }], // ≤ 6
  paperId, ribbonId, createdAt, updatedAt
}
// index: { userId: 1, updatedAt: -1 }
```

### `orders`
```ts
{
  _id, orderNo (เช่น BB-20261114-0007), userId,
  status: 'pending_payment'|'paid'|'preparing'|'out_for_delivery'|'delivered'|'cancelled'|'expired',
  // ---- snapshot (ไม่อ้างอิงข้อมูลที่แก้ได้) ----
  stems: [{ flowerId, name: {th,en}, unitPriceSatang, position, rotation, scale }],
  lotAllocations: [{ lotId, flowerId, qty }],
  paper:  { optionId, name: {th,en}, colorHex, priceSatang },
  ribbon: { optionId, name: {th,en}, colorHex, priceSatang },
  pricing: { stemsSatang, paperSatang, ribbonSatang, arrangementSatang, deliverySatang, totalSatang },
  delivery: { address: {...snapshot}, date, slot, cardMessage? },
  snapshotImageUrl,
  sourcePresetId?,
  payment: { provider: 'stripe'|'mock', paymentIntentId, status, paidAt? },
  reservationExpiresAt,
  statusHistory: [{ status, at, by }],
  createdAt, updatedAt
}
```
- order `pending_payment` = สถานะชั่วคราว **ไม่แสดงในประวัติลูกค้า** → จ่ายสำเร็จเปลี่ยนเป็น `paid` จึงถือว่าเป็น snapshot ถาวร
- หมดเวลา/จ่ายล้มเหลว → `expired` และคืนสต็อก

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

**Sold Out**: สต็อกที่ขายได้ = 0 → การ์ดดอกใน picker เป็นสีเทา + ป้าย Sold Out กดไม่ได้ · เหลือน้อยกว่าที่ช่อต้องใช้ → แสดง "เหลือ n"

**ล็อตหมดอายุ**: cron รายวันสรุปล็อตที่หมดอายุแล้วยังเหลือ (ของเสีย) ไปแสดงใน dashboard

> ⚠️ Transaction ต้องใช้ replica set — Atlas รองรับอยู่แล้ว ส่วน local ให้ docker-compose รัน `mongod --replSet rs0` + init script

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
  → POST /checkout { presetId | stems, paperId, ribbonId, addressId, date, slot, cardMessage, snapshotImage }
[api] validate → transaction ตัดสต็อก → สร้าง order(pending_payment)
      → stripe.paymentIntents.create({ amount, currency:'thb', payment_method_types:['promptpay'], metadata:{orderId} })
      → ตอบ { orderId, clientSecret }
[web] stripe.confirmPromptPayPayment(clientSecret, { payment_method: { billing_details: { email } } })
      → Stripe.js เปิด modal QR (test mode: สแกนแล้วไปหน้าทดสอบ กด Authorize/Fail ได้)
[api] POST /webhooks/stripe (raw body + verify signature)
      payment_intent.succeeded → order = paid, ยืนยันรูป snapshot
      payment_intent.payment_failed / canceled → expired + คืนสต็อก
[web] poll GET /orders/:id จนสถานะเปลี่ยน → หน้า "สั่งซื้อสำเร็จ"
```
- webhook ต้อง **idempotent** (เก็บ event id ที่ประมวลผลแล้ว)
- dev: `stripe listen --forward-to localhost:4000/webhooks/stripe`
- PromptPay ต้องใช้บัญชี Stripe ที่ประเทศไทย + สกุล THB → ถ้าสมัครไม่ได้ ใช้ `PAYMENT_PROVIDER=mock` (แสดง QR ปลอม + ปุ่ม "จำลองจ่ายสำเร็จ / ล้มเหลว" ที่เรียก endpoint ภายในแทน webhook)

---

## 6. 3D Builder

### มุมกล้อง (A4)
- กล้องมองหน้าตรงแบบไดโอรามา ฉากเหมือนโต๊ะจัดดอกไม้ แสงอุ่น โทน low-poly flat shading
- `OrbitControls`: หมุนแนวนอน ±25°, แนวตั้ง ±10°, ซูม min/max, ปิด pan
- ปุ่ม "รีเซ็ตมุมมอง"

### Layout (Mobile first)
- บนจอ: ฉาก 3D (~60% ของความสูง)
- ล่างจอ: bottom sheet แท็บ **ดอกไม้ / กระดาษ / โบว์** — carousel การ์ดแนวนอน
- แถบสรุป: จำนวน x/6 · ราคารวม · ปุ่ม เซฟ Preset / สั่งซื้อ
- Desktop: ฉากซ้าย แผงเลือกขวา

### การเพิ่มดอก (หัวใจของความเป็นเกม)
1. แตะการ์ดดอก → ดอก spawn ที่ตำแหน่งการ์ด (unproject จากจอ)
2. บินตามเส้นโค้ง bezier ไปยังช่อ ระหว่างทางหมุน + ย่อขยาย
3. ลงจอดแบบเด้ง (GSAP `elastic.out`) ที่ **ตำแหน่งสุ่มในโซนช่อ** (วงรีบนหน้าตัดกรวยกระดาษ) เอียงสุ่มเล็กน้อย
4. สุ่มแบบเว้นระยะขั้นต่ำ (ลองใหม่สูงสุด 20 ครั้ง) เพื่อไม่ให้ดอกซ้อนกัน
5. ครบ 6 แล้วแตะเพิ่ม → ช่อสั่น + toast

### การจัดดอก
- ลาก: raycast ลงระนาบที่หันหน้าเข้ากล้อง ผ่านจุดศูนย์กลางช่อ แล้ว clamp อยู่ในโซนช่อ (เพราะกล้องค่อนข้างคงที่ การลากบนระนาบนี้จึงเป็นธรรมชาติ)
- ระหว่างลากดอกยกขึ้นนิดหน่อย + เงา
- ลบ: ลากออกนอกช่อไปถังขยะ หรือแตะค้างแล้วกด ✕
- เก็บ transform ของแต่ละก้านใน Zustand → ใช้เซฟ Preset / snapshot

### กระดาษและโบว์
- สร้างจากโค้ด (procedural mesh) ไม่ใช้ไฟล์โมเดล → เปลี่ยนสี = เปลี่ยน `material.color` ทันที
- เปลี่ยนแล้วมี animation เล็ก ๆ (กระดาษพองขึ้น/โบว์หมุน)

### ดอกที่ Sold Out ใน Preset
- material เป็นสีเทา + โปร่ง 50% + ไอคอนบนหัวดอก

### Snapshot
- ตอนกด checkout: ตั้งกล้องกลับมุมมาตรฐาน → render หนึ่งเฟรม → `canvas.toDataURL('image/png')` ขนาด 800×800 → แนบไปกับ checkout
- api อัปโหลดขึ้น Cloudinary แบบ temp → เมื่อ `paid` ย้ายเป็นถาวร / เมื่อ `expired` ลบทิ้ง
- เก็บ transform ไว้ใน order ด้วย → admin กดดูแบบ 3D read-only ได้ภายหลัง

### Performance
- lazy-load หน้า builder (`dynamic(..., { ssr:false })`)
- `dpr={[1, 2]}`, preload `useGLTF`, ใช้ instancing ถ้ามีดอกชนิดเดียวกันหลายก้าน
- งบประมาณ: ดอกละ ≤ 2k triangles, ไฟล์ ≤ 150KB หลังบีบอัด, ทั้งฉาก ≤ 3MB

### ระหว่างรอโมเดลจริง
- ใช้ **placeholder** (ทรงกระบอก + ทรงกลมสีตาม `colorHex`) ไปก่อน → ทีม 3D ไม่ต้องรอไฟล์จาก Blender

---

## 7. 3D Assets Pipeline (Blender + blender-mcp)

**มาตรฐานไฟล์ดอกไม้**
| รายการ | ค่า |
|---|---|
| ชื่อไฟล์ | `flower_<slug>.glb` |
| แกน | Y-up, จุด origin อยู่ **ปลายก้านด้านล่าง** |
| ขนาด | ก้านยาว ~0.35 หน่วย, หัวดอกกว้าง ~0.08–0.12 |
| Shading | flat shading, low poly |
| วัสดุ | 1 material ใช้ vertex color หรือ palette texture เล็ก ๆ ที่ใช้ร่วมกันทุกดอก |
| Triangles | ≤ 2,000 ต่อดอก |
| Export | glTF Binary (.glb) แล้วบีบด้วย `gltf-transform optimize --compress meshopt` |

**Style guide** (ให้ทุกดอกดูเป็นชุดเดียวกัน): โทนพาสเทลอิ่มตัวปานกลาง, ใบไม้สีเขียวโทนเดียวกันทุกดอก, กลีบเป็นแผ่นเหลี่ยมพับ ไม่โค้งมน

**ขั้นตอน**: Claude Code สั่ง Blender ผ่าน MCP สร้างโมเดลด้วย Python → ถ่ายภาพ viewport ตรวจ → แก้ → บันทึก `.blend` ลง `assets/blender/` → รัน `assets/blender/export.py` ส่งออก glb ทั้งหมด

---

## 8. หน้าเว็บ (prefix `/th` `/en`)

**ลูกค้า**
| Route | หน้าที่ |
|---|---|
| `/` | Landing + ปุ่มเริ่มจัดช่อ |
| `/login`, `/register` | |
| `/builder` · `/builder?preset=:id` | ฉาก 3D |
| `/checkout` | เลือกที่อยู่ วัน ช่วงเวลา ข้อความการ์ด → จ่ายเงิน |
| `/orders` · `/orders/:id` | ประวัติ + รายละเอียด (รูป snapshot, สถานะ timeline) |
| `/account/profile` | แก้ชื่อ เบอร์ ภาษา เปลี่ยนรหัสผ่าน |
| `/account/addresses` | CRUD ที่อยู่ + ตั้งที่อยู่หลัก |
| `/account/presets` | รายการ Preset (รูปย่อ) → แก้ (เปิดใน builder) / เปลี่ยนชื่อ / ลบ / สั่งซื้อ |

**แอดมิน** (`/admin/*`, ต้องเป็น role admin)
| Route | หน้าที่ |
|---|---|
| `/admin` | Dashboard |
| `/admin/flowers` | CRUD ดอกไม้ + จัดการล็อตสต็อก (รับเข้า/ดูวันหมดอายุ) |
| `/admin/options` | CRUD กระดาษ/โบว์ |
| `/admin/presets` | ดู/แก้/ลบ Preset ของลูกค้า (กรองตามลูกค้า) |
| `/admin/customers` | CRUD ลูกค้า (ระงับบัญชีแทนการลบจริง) |
| `/admin/orders` | รายการ order + เปลี่ยนสถานะ + ดู snapshot/3D |
| `/admin/delivery` | ค่าส่งรายจังหวัด |

**Dashboard**: ยอดขายวันนี้ / 7 วัน / 30 วัน (กราฟเส้น) · order แยกตามสถานะ · ดอกขายดี top 5 · สต็อกใกล้หมด · ล็อตจะหมดอายุภายใน 2 วัน · ของเสียจากล็อตหมดอายุ · ลูกค้าใหม่

---

## 9. API (สรุป)

```
POST   /auth/register | /auth/login | /auth/refresh | /auth/logout
GET    /me                      PATCH /me            PATCH /me/password
GET/POST/PATCH/DELETE /me/addresses[/:id]            POST /me/addresses/:id/default
GET    /catalog                 # ดอกไม้ + สต็อกที่ขายได้ + options + ค่าส่ง (public)
GET/POST/PATCH/DELETE /me/presets[/:id]              # POST ตอบ 409 PRESET_LIMIT ถ้าครบ 5
POST   /checkout                GET /me/orders       GET /me/orders/:id
POST   /webhooks/stripe
# admin
GET    /admin/dashboard
CRUD   /admin/flowers           CRUD /admin/flowers/:id/lots
CRUD   /admin/options           CRUD /admin/presets   CRUD /admin/customers
GET    /admin/orders            PATCH /admin/orders/:id/status
CRUD   /admin/delivery-zones
```
- Auth: access token อายุสั้น + refresh token ใน httpOnly cookie, hash รหัสผ่านด้วย argon2
- Error format เดียวกันทุก endpoint: `{ code, message, details? }` (`code` ใช้แปลข้อความ th/en ฝั่ง web)

---

## 10. Milestones และการแบ่ง Agent

| # | งาน | วิธีทำ |
|---|---|---|
| M0 | Monorepo, shared package, docker Mongo replica set, ESLint/Prettier, CLAUDE.md | session เดียว |
| M1 | Auth, users/addresses, flowers/lots/options, catalog, pricing, **API contract ครบใน shared** | session เดียว |
| M2 | Web shell: i18n, layout mobile-first, auth pages, profile, addresses | ── แยกทีมได้ ── |
| M3 | 3D Builder (placeholder ก่อน) + presets | ทีม 3D |
| M4 | Checkout + Stripe + FIFO allocation + orders + snapshot | ทีม API + Web |
| M5 | Admin ทั้งหมด + dashboard | ทีม Admin |
| M6 | โมเดลดอกไม้จริงใน Blender | ทีม Assets (เครื่องที่เปิด Blender, agent เดียว) |
| M7 | Seed data, Playwright e2e, deploy, README + บัญชี demo | session เดียว |

กติกาการแยกทีม: แต่ละทีมแก้ได้เฉพาะโฟลเดอร์ของตัวเอง · ถ้าต้องเปลี่ยน `packages/shared` ให้แจ้ง lead ก่อน · ใช้ git worktree / branch แยก

---

## 11. Deploy & Environment

| ส่วน | ที่ | หมายเหตุ |
|---|---|---|
| web | Vercel | |
| api | Railway หรือ Render | webhook ต้องมี URL สาธารณะ; Render แผนฟรีมี cold start (Stripe retry webhook ให้อยู่แล้ว) |
| db | MongoDB Atlas | รองรับ transaction |
| รูป | Cloudinary | |

```
# api
MONGODB_URI=
JWT_ACCESS_SECRET=          JWT_REFRESH_SECRET=
STRIPE_SECRET_KEY=sk_test_  STRIPE_WEBHOOK_SECRET=whsec_
PAYMENT_PROVIDER=stripe|mock
CLOUDINARY_URL=
WEB_ORIGIN=https://...
# web
NEXT_PUBLIC_API_URL=
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_
```

**Seed**: ดอกไม้ 6–8 ชนิด + ล็อตหลายวันที่ (มีทั้งใกล้หมดอายุและหมดแล้ว), กระดาษ 5 สี, โบว์ 5 สี, admin 1 บัญชี, ลูกค้า demo 1 บัญชีพร้อม Preset 3 อันและ order ตัวอย่าง
