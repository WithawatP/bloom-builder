---
name: Bloom Builder — Cloud Cream
version: 1.0
description: ครีมนุ่มแบบก้อนเมฆ เลย์เอาต์ห้องแต่งตัวในเกม ฉาก 3D low-poly เป็นพระเอก
colors:
  background: "#f3ece1"
  cloud: "#fdfaf5"
  cloud-2: "#f8f2e9"
  ink: "#4a3226"
  muted: "#6e5747"
  line: "#e6dccd"
  olive: "#8b8f3c"
  olive-text: "#5f6326"
  salmon: "#e9a593"
  sky: "#8eaedb"
  peach: "#f7e3d4"
  price: "#8a4527"
  danger: "#9a4a36"
typography:
  family-latin: Lexend
  family-thai: Mitr
  h1: { size: 24px, weight: 500 }
  h2: { size: 20px, weight: 500 }
  body: { size: 16px, weight: 400, line-height: 1.65 }
  small: { size: 14px, weight: 400 }
  caption: { size: 12px, weight: 400 }
  price: { size: 26px, weight: 600, numeric: tabular }
rounded:
  pill: 999px
  sheet: 32px
  panel: 36px
  tile: 26px
  card: 28px
  field: 16px
  icon-box: 16px
spacing: [4, 8, 12, 16, 20, 24, 32, 44]
---

# DESIGN.md — Bloom Builder

ไฟล์นี้กำหนด "หน้าตา" ของทั้งเว็บ ส่วน "การทำงาน" อยู่ใน `docs/SPEC.md` และกฎโปรเจกต์อยู่ใน `CLAUDE.md`
ลำดับความสำคัญเมื่อขัดกัน: **SPEC.md / CLAUDE.md > DESIGN.md > taste-skill**

Figma = https://www.figma.com/design/IFzOmejMR0I1MOiXVewFsl

ต้นแบบที่อนุมัติแล้ว: Claude Design canvas "Bloom Builder — 3 Design Directions" → แบบ **C (ธีมครีมนุ่มแบบเมฆ)** ทั้งเดสก์ท็อปและมือถือ

---

## 1. บรรยากาศ (Visual Theme)

- **นุ่ม ฟู อุ่น เหมือนก้อนเมฆสีครีม** — พื้นเรียบไม่มีลาย ความลึกมาจาก "เงานุ่ม" ไม่ใช่เส้นขอบหรือลวดลาย
- **เลย์เอาต์แบบห้องแต่งตัวในเกม** — หมวดอยู่ซ้าย ช่อดอกเป็นพระเอกกลางจอ รายการของอยู่ขวา ราคารวมอยู่มุมขวาล่าง
- **3D เป็นพระเอก UI เป็นเฟอร์นิเจอร์** — UI ต้องเงียบพอให้ช่อดอกเด่น ใช้สีเข้มเฉพาะจุดที่ต้องตัดสินใจ
- คำที่ใช้บรีฟ: *cozy, pillowy, calm, handmade-game, quiet confidence* · คำที่ห้าม: *corporate, neon, glassmorphism, gradient hero*

---

## 2. สี (Color Palette & Roles)

| Token | Hex | ใช้กับ |
|---|---|---|
| `background` | `#f3ece1` | พื้นหลังทั้งหน้า และ **clear color ของฉาก 3D** (ต้องตรงกันเป๊ะ) |
| `cloud` | `#fdfaf5` | พื้นผิวที่ "ลอย": ปุ่มกลม การ์ดดอก ชิป แถบ header item |
| `cloud-2` | `#f8f2e9` | พื้นผิวรอง: แผงรายการ, bottom sheet, การ์ดที่กดไม่ได้, ปุ่มตะกร้า |
| `ink` | `#4a3226` | ตัวอักษรหลัก ไอคอน ปุ่ม primary (ทุกหน้ายกเว้นปุ่มตะกร้าในหน้า builder) |
| `muted` | `#6e5747` | ตัวอักษรรอง label ไอคอนหมวดที่ไม่ได้เลือก |
| `line` | `#e6dccd` | เส้นแบ่งบาง จุดสถานะว่าง เส้นขอบช่องกรอก |
| `olive` | `#8b8f3c` | สถานะ "เลือกแล้ว/อยู่ในช่อ" (ขอบ 2px, badge ✓, ป้ายจำนวน) — **พื้นหลังหรือเส้นเท่านั้น** |
| `olive-text` | `#5f6326` | ตัวอักษรสถานะบวก (เช่น "ในช่อ ×2", "ชำระแล้ว") |
| `salmon` | `#e9a593` | สีประกอบอุ่น: ป้ายตัวเลขเล็ก, ไฮไลต์ — พื้นหลังเท่านั้น |
| `sky` | `#8eaedb` | สีประกอบเย็น: ไอคอน Preset — พื้นหลังเท่านั้น |
| `peach` | `#f7e3d4` | แถบราคารวม |
| `price` | `#8a4527` | ตัวเลขราคารวมบนแถบ peach |
| `danger` | `#9a4a36` | "หมดชั่วคราว", error, ปุ่มลบ |

**กฎสี**
- สัดส่วนโดยประมาณ: ครีม/ขาวเมฆ 85% · น้ำตาล ink 10% · สีประกอบ (olive/salmon/sky/peach) ≤ 5%
- สีประกอบห้ามใช้เป็นสีตัวอักษรบนพื้นครีม (คอนทราสต์ไม่ถึง) ถ้าต้องการตัวอักษรสีเขียว ใช้ `olive-text`
- คอนทราสต์ที่ตรวจแล้ว: `ink` บน `background` 9.3:1 · `muted` บน `background` 5.3:1 · `price` บน `peach` 5.7:1 · ข้อความ cloud บน `ink` 10.5:1
- ห้ามสร้างสีใหม่นอกตารางนี้ ถ้าจำเป็นจริงให้เพิ่มลงไฟล์นี้ก่อน
- สีเดิมจาก M1 (`#586158`, `D-background`, `D-text`, Literata, Plus Jakarta Sans) **เลิกใช้แล้ว**

---

## 3. ตัวอักษร (Typography)

- **Lexend** สำหรับละตินและตัวเลข · **Mitr** สำหรับภาษาไทย
- stack: `font-family: var(--font-lexend), var(--font-mitr), sans-serif` — Lexend ไม่มีอักษรไทย เบราว์เซอร์จะใช้ Mitr กับตัวไทยเอง
- โหลดด้วย `next/font/google`: Lexend `subsets: ['latin']`, weight 300–600 · Mitr `subsets: ['thai','latin']`, weight 300–500
- Mitr หนาและกลมอยู่แล้ว: **ใช้น้ำหนักสูงสุด 500 กับข้อความไทย** (600 ใช้เฉพาะตัวเลขราคาที่เป็น Lexend)

| ระดับ | ขนาด / น้ำหนัก | ใช้กับ |
|---|---|---|
| h1 | 24 / 500 (มือถือ 20) | ชื่อหน้า "ห้องจัดช่อ" |
| h2 | 20 / 500 (มือถือ 17) | หัวแผง "ดอกไม้" |
| body | 16 / 400, line-height 1.65 | ข้อความทั่วไป |
| small | 14 / 400–500 | ชิป ปุ่ม label |
| caption | 12–13 / 400 | ชื่อดอกในการ์ด, คำอธิบายรอง |
| price | 26 / 600, `font-variant-numeric: tabular-nums` | ราคารวม |

- ห้าม `letter-spacing` ติดลบ (สระและวรรณยุกต์ไทยชนกัน) · ห้ามตัวพิมพ์ใหญ่ทั้งคำ (uppercase) กับหัวข้อ
- ข้อความไทยหลายบรรทัด line-height ≥ 1.6 · ราคาใช้ `฿390` ไม่มีเว้นวรรค
- ทุกข้อความผ่าน next-intl — ความยาวภาษาอังกฤษต่างจากไทย อย่ากำหนดความกว้างตายตัวให้ปุ่มที่มีข้อความ

---

## 4. ความลึกและเงา (Depth & Elevation) — หัวใจของธีม

เงาเป็นโทนน้ำตาลอุ่นเสมอ (`rgba(110,80,50,…)`) ห้ามใช้เงาดำ ทุกชิ้นที่ "ลอย" มีไฮไลต์ขาวที่ขอบบน (`--lift`)

```css
--shadow-sm: 0 1px 2px rgba(110,80,50,.07), 0 6px 14px rgba(110,80,50,.10);
--shadow-md: 0 1px 3px rgba(110,80,50,.07), 0 10px 22px rgba(110,80,50,.11), 0 22px 40px rgba(110,80,50,.06);
--shadow-lg: 0 2px 4px rgba(110,80,50,.07), 0 14px 28px rgba(110,80,50,.13), 0 30px 54px rgba(110,80,50,.07);
--lift: inset 0 1px 0 rgba(255,255,255,.9);
```

| ระดับ | ใช้กับ |
|---|---|
| 0 (ไม่มีเงา) | พื้นหลัง, การ์ดที่ disabled / หมดชั่วคราว |
| sm + lift | ปุ่มกลมเครื่องมือ, ชิป, การ์ดดอกปกติ, ไอคอน header |
| md + lift | หมวดที่เลือก, การ์ดดอกที่อยู่ในช่อ, แถบราคา peach |
| lg + lift | ปุ่มตะกร้า, modal, dropdown |

- แผงรายการ (`cloud-2`) ใช้ `shadow-sm` + `inset 0 1px 0 rgba(255,255,255,.7)` เพื่อให้ดูเป็นถาดนุ่ม ไม่ใช่การ์ดลอย
- ห้ามซ้อนเงาเกิน 3 ชั้น ห้ามใช้ blur เกิน 60px · ห้าม border + เงาพร้อมกันบนชิ้นเดียว (ยกเว้น ring สถานะ olive)

---

## 5. รูปทรงและระยะ (Shape & Spacing)

- มุมโค้ง: pill `999px` (ปุ่ม ชิป ไอคอนกลม) · การ์ดดอก `26px` · การ์ด/แผงฟอร์ม (checkout, บัญชี) `28px` · แผง `36px` · bottom sheet `32px 32px 0 0` · ช่องกรอก `16px` · กล่องไอคอนสี่เหลี่ยม `16px` (มือถือ `14px`)
- ระยะ: base 4px ใช้เฉพาะ `4, 8, 12, 16, 20, 24, 32, 44`
- ขอบหน้าจอ: เดสก์ท็อป 44px · แท็บเล็ต 24px · มือถือ 16–18px
- พื้นที่แตะขั้นต่ำ 44×44px ทุกปุ่ม (ปุ่มเครื่องมือเดสก์ท็อป 50px)
- ไอคอน: เส้น (stroke) 1.8–2px ปลายมน ขนาด 20–26px สีตาม `currentColor` ห้ามอีโมจิ

---

## 6. คอมโพเนนต์ (Component Stylings)

### ปุ่ม
| ชนิด | หน้าตา |
|---|---|
| primary | พื้น `ink` ตัวอักษร `cloud` pill สูง 48px · เงา `0 8px 18px rgba(74,50,38,.22)` |
| secondary | พื้น `cloud` ตัวอักษร `ink` + `shadow-sm` + `lift` |
| ghost | ไม่มีพื้น ตัวอักษร `muted` → hover เป็น `ink` |
| danger | พื้น `cloud` ตัวอักษร `danger` · ยืนยันทุกครั้งก่อนลบ |
| icon (กลม) | `cloud` วงกลม 44–50px + `shadow-sm` + `lift` ต้องมี `aria-label` |

สถานะทุกปุ่ม: hover ยกขึ้น `translateY(-1px)` + เงาขึ้นหนึ่งระดับ · กด `translateY(1px)` + เงาลดหนึ่งระดับ · focus-visible `outline: 3px solid rgba(139,143,60,.55); outline-offset: 3px` · disabled ไม่มีเงา opacity .5

### แถบหมวด (Category rail)
- เดสก์ท็อป: แนวตั้งซ้ายสุด ปุ่มวงกลม 60px + ชื่อใต้ไอคอน · มือถือ: แถวแนวนอน 48px
- ที่เลือก: พื้น `cloud` + `shadow-md` + ไอคอน/ชื่อ `ink` weight 500 · ไม่ได้เลือก: ไม่มีพื้น ไอคอน/ชื่อ `muted`
- หมวด: ดอกไม้ · กระดาษ · โบว์ · Preset (`aria-pressed`)

### การ์ดดอก (Flower tile)
- สี่เหลี่ยมจัตุรัส (`aspect-ratio:1`) มุม 26px ภาพ thumbnail ดอก low-poly กลางการ์ด ชื่อ (caption, `muted`) และราคา (13/500, `ink`) อยู่ใต้การ์ด ไม่อยู่ในการ์ด
- ปกติ: `cloud` + `shadow-sm` + `lift`
- อยู่ในช่อ: `shadow-md` + ring `inset 0 0 0 2px olive` + badge ✓ วงกลม olive 26px มุมขวาบน (ล้นออกนอกการ์ด 8px)
- หมดชั่วคราว: `cloud-2` ไม่มีเงา ภาพ `grayscale(1) opacity .38` ข้อความ "หมดชั่วคราว" สี `danger` · `disabled`
- เหลือน้อยกว่าที่ต้องใช้: ข้อความ "เหลือ n" สี `muted` แทนราคา
- กริด: เดสก์ท็อป 4 คอลัมน์ gap 16/18 · มือถือ 4 คอลัมน์ gap 10 (แถวเดียวเลื่อนในแผง)

### ชิปนับก้าน (Stem counter)
- pill `cloud` + `shadow-sm` เหนือช่อ: จุด 6 จุด (8px, เต็ม = `ink`, ว่าง = `line`) + "5 / 6 ก้าน"
- ครบ 6 แล้วแตะเพิ่ม: ชิปสั่น 2 รอบ (200ms) + toast "ช่อเต็มแล้ว (สูงสุด 6 ก้าน)"

### แถบสั่งซื้อ (Total bar) — แบบร้านค้าในเกม
- แคปซูล `peach` สูง 60px (มือถือ 50px) + `shadow-md`
- ซ้ายสุด: วงกลม `cloud` ไอคอนดอก + ป้ายจำนวนก้าน (olive, ตัวขาว) ที่มุมซ้ายบน
- "รวม" (16/500 `ink`) + "฿390" (27/600 `price`)
- **ปุ่มตะกร้า**: วงกลม 96px (มือถือ 76px) ซ้อนทับปลายขวาของแคปซูล พื้น `cloud-2` ขอบ `4px cloud` + `shadow-lg` + `inset 0 2px 0 rgba(255,255,255,.9)` + `inset 0 -6px 12px rgba(110,80,50,.08)` ไอคอนตะกร้า + "สั่งซื้อ" ใต้ไอคอน — **ไม่ใช่ปุ่มทึบสีเข้ม** ต้องดูพองนุ่มเหมือนปุ่มในเกม
- ราคาห่างปุ่มตะกร้าอย่างน้อย 16px (padding ขวาของแคปซูล = ส่วนที่ปุ่มทับ + 16px) ตัวเลขใช้ `tabular-nums`
- ป้ายจำนวนก้านซ่อนเมื่อเป็น 0
- กดไม่ได้ (ยังไม่มีดอก หรือมีดอกหมดในช่อ): แคปซูลและปุ่มตะกร้า **พื้นทึบเหมือนปกติ** (ไม่ใช้ opacity) จางเฉพาะไอคอนและตัวหนังสือเป็นสี `muted` · `aria-disabled="true"` (ยังโฟกัสได้) + `cursor: not-allowed` ไม่มี hover lift · แสดงเหตุผลใต้แถบ
- `aria-label="สั่งซื้อ ราคารวม 390 บาท"`

### แผงรายการ / Bottom sheet
- เดสก์ท็อป: แผง `cloud-2` มุม 36px padding 24–28px หัวแผง h2 + "ราคาต่อก้าน" (caption `muted`) ชิดขวา
- มือถือ: bottom sheet `cloud-2` มุมบน 32px เงา `0 -12px 32px rgba(110,80,50,.07)` มีหัวแผง → กริด → แถบสั่งซื้อ

### ฟอร์ม (checkout / ที่อยู่ / โปรไฟล์)
- ช่องกรอก: พื้น `cloud` ขอบ `1px line` มุม 16px สูง 48px · focus: ขอบ `olive` + ring เดียวกับปุ่ม
- label อยู่เหนือช่อง (14/500 `ink`) · ข้อความ error ใต้ช่อง (13 `danger`) พร้อมไอคอน
- dropdown จังหวัด/เขต/แขวง ใช้หน้าตาเดียวกับช่องกรอก

### อื่น ๆ
- toast: pill `ink` ตัวอักษร `cloud` ลอยล่างกลาง หายใน 3 วิ
- modal: `cloud` มุม 32px `shadow-lg` ฉากหลัง `rgba(74,50,38,.28)` (ไม่ blur)
- สถานะ order: ชิปพื้น `cloud-2` จุดสีนำหน้า (รอชำระ `muted` · ชำระแล้ว `olive` · กำลังจัด `salmon` · กำลังส่ง `sky` · สำเร็จ `olive` · ยกเลิก/หมดเวลา `danger`) ข้อความ `ink`
- loading: skeleton สี `cloud-2` กระพริบอ่อน (ไม่ใช้ spinner วงกลมสีฟ้า)
- empty state: ภาพดอก low-poly หนึ่งดอก + ประโยคเดียว + ปุ่ม secondary

---

## 7. ฉาก 3D

| หัวข้อ | กฎ |
|---|---|
| สไตล์ | low-poly, **flat shading** (`flatShading: true`), ไม่มี texture ภาพถ่าย, ไม่มี outline |
| พื้นหลัง | `gl.setClearColor('#f3ece1')` ตรงกับ `background` — ห้าม skybox / environment map ที่เห็นได้ |
| แท่นวาง | **ก้อนเมฆ**: ทรงกลมแบนหลายลูกซ้อนกัน สี `#fdfaf5` ด้านล่าง `#efe5d6` + contact shadow |
| แสง | นุ่ม เงาตัดกันน้อย ร่องไม่ดำ (อ้างอิง `docs/design/refs/wrap-*.png`): `hemisphereLight` sky `#fff6ea` ground `#e3d6c3` intensity 1.5 · `directionalLight` จากซ้ายบน สี `#fff1df` intensity 1.0 · ไม่ใช้แสงสีจัด · ไม่ใช้ post-processing หนัก (SSAO, shadow map) ความนุ่มในร่องมาจาก AO (vertex color) ในโมเดล |
| เงา | drei `<ContactShadows opacity={0.28} blur={3.5} color="#6e5030" />` ฟุ้งกว้าง ใต้ช่อ (บนผิวเมฆ) และใต้แท่น — ไม่ใช้ shadow map จริง (ประหยัดมือถือ) |
| กล้อง | ตาม SPEC §6: เดสก์ท็อป ≥ 1024px หมุนรอบช่อ 360° จำกัดมุมก้มเงย · มือถือ/แท็บเล็ต หมุนแนวนอน ±25° แนวตั้ง ±10° · ซูมจำกัด ไม่มี pan |
| ช่อลอย | ลอยเหนือแท่นเมฆ 0.04 · ขยับขึ้นลงช้า ๆ เฉพาะเดสก์ท็อป หยุดเมื่อแท็บซ่อนหรือไม่มีการโต้ตอบ 8 วิ · ไม่ลอยเมื่อ reduced motion |
| ใบไม้/ก้าน | `#7d8f6e` (สว่าง `#8a9b7b` / เงา `#6e8060`) ทุกดอกใช้เขียวชุดเดียวกัน |
| ดอกหมด (ใน Preset) | material สีเทา `#bdb6ab` opacity .45 + ไอคอนเตือนลอยเหนือดอก |
| ระหว่างลาก | ดอกยกขึ้น 0.03 หน่วย + contact shadow เข้มขึ้นเล็กน้อย |

**พาเลตต์ดอก (ปรับความสว่างได้ ±8% แต่คงโทน)**
กุหลาบชมพู `#e2a49c` · กุหลาบแดง `#c4706a` · พีโอนี `#f2d0c4` · ทิวลิป `#f0b58f` · ทิวลิปขาว `#f4ece0` · เดซี่ `#fffaf0` (เกสร `#dcb24f`) · ลิลลี่ `#f6efe4` · ไฮเดรนเยีย `#b9c3d6`
หลีกเลี่ยงสีอิ่มจัด (saturation > 60%) และสีนีออน

**กระดาษห่อ:** บลัช `#efc2b3` · คราฟต์ `#d8bf9f` · ครีม `#f1e8d8` · เซจ `#a9b5a2` · เทาหมอก `#cfcfcb`
**โบว์:** โอลีฟ `#8b8f3c` · แซลมอน `#e9a593` · ฟ้า `#8eaedb` · ครีม `#efe4cf` · โกโก้ `#7d6455`
(ค่าเหล่านี้คือค่าเริ่มต้นใน seed — admin เปลี่ยนได้)

**Thumbnail ในการ์ด:** render ดอกเดี่ยวมุมเดียวกันทุกดอก พื้นโปร่งใส ขนาด 256×256 · ระหว่างยังไม่มีโมเดลจริงใช้ SVG low-poly ชั่วคราว

---

## 8. แอนิเมชัน (Motion)

- ค่าเริ่มต้น: `200ms cubic-bezier(.2,.8,.2,1)` สำหรับ hover/press/เปลี่ยนแท็บ
- ดอกบินเข้าช่อ: 650ms ตามเส้นโค้ง bezier หมุน 1 รอบระหว่างทาง → ลงจอด GSAP `elastic.out(1, 0.55)` 450ms → แท่นเมฆยุบลงนิดหนึ่ง (scaleY .97) แล้วเด้งคืน
- เปลี่ยนกระดาษ/โบว์: สีเปลี่ยน 300ms + กระดาษพองขึ้น scale 1.03 แล้วคืน
- bottom sheet: เลื่อนขึ้น 280ms
- `prefers-reduced-motion`: ดอกปรากฏในตำแหน่งทันที (fade 150ms) ไม่มีเด้ง ไม่มีสั่น

---

## 9. เลย์เอาต์ (Layout Principles)

### หน้าจัดช่อ — เดสก์ท็อป (≥1024px)
```
[header: ไอคอน+"ห้องจัดช่อ"                          Preset 2/5 · บัญชี]
[แถบหมวด] [ฉาก 3D: ชิปนับก้าน / ช่อบนแท่นเมฆ] [ปุ่มเครื่องมือ] [แผงรายการ 4 คอลัมน์]
                                                     [แถบสั่งซื้อ มุมขวาล่าง]
```
- ฉาก 3D ยืดเต็มที่เหลือ (`flex: 999 1 420px`) แผงรายการกว้างสูงสุด 480px
- ปุ่มเครื่องมือ (หมุน / รีเซ็ตมุมมอง / ย้อนกลับ) คอลัมน์แนวตั้งระหว่างฉากกับแผง

### หน้าจัดช่อ — มือถือ (<768px, ออกแบบที่ 375–390px ก่อน)
```
[header] → [หมวดแนวนอน] → [ฉาก 3D + ปุ่มเครื่องมือลอยขวา] → [bottom sheet: กริด + แถบสั่งซื้อ]
```
- ฉาก 3D ต้องเห็นอย่างน้อย 40% ของความสูงจอเสมอ

### แท็บเล็ต (768–1023px)
- แถบหมวดแนวตั้ง + ฉาก 3D ด้านบน · แผงรายการเต็มความกว้างด้านล่าง

### หน้าอื่น
- **Landing**: ช่อดอก 3D (หรือภาพนิ่ง) บนแท่นเมฆเป็นภาพหลัก หัวข้อ h1 ขยายเป็น 40–48px ได้ ปุ่ม primary "เริ่มจัดช่อ" — ไม่มีการ์ด feature 3 ใบเรียงกัน
- **Checkout / บัญชี / ประวัติคำสั่งซื้อ**: คอลัมน์เดียวกว้างสูงสุด 720px บนพื้น `background` แบ่งกลุ่มด้วยแผง `cloud` มุม 28px + `shadow-sm` · สรุปราคาเป็นแผงติดขวา (เดสก์ท็อป) / แถบล่าง (มือถือ)
- **Admin**: ใช้ token ชุดเดียวกัน แต่ **แบนกว่า**: แผงใช้ `shadow-sm` ไม่มี `lift` ไม่มีเงา md/lg · ตารางพื้น `cloud` แถวคั่นด้วย `line` ความสูงแถว 48px · ตัวเลขเป็น `tabular-nums` · sidebar ซ้าย 240px พื้น `cloud-2` · กราฟใช้ olive / salmon / sky / ink ตามลำดับ

---

## 10. ทำ / ห้ามทำ (Do's and Don'ts)

**ทำ**
- ให้ความลึกมาจากเงานุ่ม + ไฮไลต์ขาวขอบบน
- ใช้ `ink` เป็นจุดตัดสินใจเพียงจุดเดียวต่อหน้าจอ
- ใช้ thumbnail ดอกจริงจากโมเดล 3D (หรือ SVG low-poly ชั่วคราว) ในทุกที่ที่พูดถึงดอก
- ใส่ข้อความ "หมดชั่วคราว" เป็นคำ ไม่ใช้สีอย่างเดียว

**ห้าม (กัน AI slop)**
- ลายพื้นหลัง, noise, grain, gradient wash, glassmorphism / backdrop-blur
- การ์ดมีแถบสีด้านซ้าย, กริดการ์ด feature 3 ใบ, hero ตัวอักษรกลางจอพร้อม gradient
- อีโมจิในอินเทอร์เฟซ, ไอคอนสีสันหลายสี, spinner สีฟ้า
- เงาดำ, เงาหนา blur ใหญ่, ขอบ 1px สีเทาทุกการ์ด
- ตัวพิมพ์ใหญ่ทั้งคำ, letter-spacing ติดลบ, ฟอนต์อื่นนอกจาก Lexend/Mitr
- ปุ่มทึบสีเข้มสำหรับปุ่มตะกร้าในหน้า builder (ใช้ปุ่มกลมนุ่มตามข้อ 6)
- สีม่วง/น้ำเงินสด/เขียวนีออน ที่ไม่อยู่ในพาเลตต์

---

## 11. Implementation (Tailwind v4 + next/font)

```css
/* apps/web/app/globals.css */
@import "tailwindcss";

@theme {
  --color-background: #f3ece1;
  --color-cloud: #fdfaf5;
  --color-cloud-2: #f8f2e9;
  --color-ink: #4a3226;
  --color-muted: #6e5747;
  --color-line: #e6dccd;
  --color-olive: #8b8f3c;
  --color-olive-text: #5f6326;
  --color-salmon: #e9a593;
  --color-sky: #8eaedb;
  --color-peach: #f7e3d4;
  --color-price: #8a4527;
  --color-danger: #9a4a36;

  --font-sans: var(--font-lexend), var(--font-mitr), sans-serif;

  --radius-tile: 26px;
  --radius-card: 28px;
  --radius-panel: 36px;
  --radius-sheet: 32px;
  --radius-field: 16px;

  --shadow-sm: 0 1px 2px rgba(110,80,50,.07), 0 6px 14px rgba(110,80,50,.10);
  --shadow-md: 0 1px 3px rgba(110,80,50,.07), 0 10px 22px rgba(110,80,50,.11), 0 22px 40px rgba(110,80,50,.06);
  --shadow-lg: 0 2px 4px rgba(110,80,50,.07), 0 14px 28px rgba(110,80,50,.13), 0 30px 54px rgba(110,80,50,.07);
  --shadow-lift: inset 0 1px 0 rgba(255,255,255,.9);

  /* ค่าจากข้อ 6 ที่ทำเป็น token */
  --color-scrim: rgba(74,50,38,.28);              /* ฉากหลัง modal */
  --shadow-ink: 0 8px 18px rgba(74,50,38,.22);    /* ปุ่ม primary */
  --shadow-sheet: 0 -12px 32px rgba(110,80,50,.07); /* bottom sheet มือถือ */
}
```

```ts
// apps/web/app/[locale]/layout.tsx
import { Lexend, Mitr } from 'next/font/google';
const lexend = Lexend({ subsets: ['latin'], weight: ['300', '400', '500', '600'], variable: '--font-lexend' });
const mitr = Mitr({ subsets: ['thai', 'latin'], weight: ['300', '400', '500'], variable: '--font-mitr' });
// <html className={`${lexend.variable} ${mitr.variable}`}>
```

- ชิ้นที่ลอยใช้ `shadow-sm` คู่กับ `shadow-lift` เสมอ: `class="bg-cloud shadow-[var(--shadow-sm),var(--shadow-lift)]"` หรือทำ utility `.float-sm / .float-md / .float-lg`
- ค่าสีของฉาก 3D ให้ import จาก `packages/shared/src/theme.ts` ที่เป็นแหล่งเดียวกับ CSS (ห้ามพิมพ์ hex ซ้ำในคอมโพเนนต์ 3D)

---

## 12. คำสั่งสำหรับ Agent (Agent Prompt Guide)

- ก่อนทำ UI ใด ๆ อ่านไฟล์นี้ทั้งหมด แล้วเปิดต้นแบบแบบ C ใน canvas เป็นตัวอ้างอิงหน้าตา
- สร้างจาก token ในข้อ 2–5 เท่านั้น ถ้าต้องการค่าใหม่ ให้ถามหรือเพิ่มลงไฟล์นี้ก่อน
- ทุกคอมโพเนนต์ต้องมีสถานะครบ: ปกติ / hover / กด / focus-visible / disabled และ loading / empty / error ถ้ามีข้อมูล
- ตรวจที่ความกว้าง 375px ก่อนเสมอ แล้วค่อย 768 และ 1280
- taste-skill ใช้เป็นตัวช่วยเรื่องจังหวะ ระยะ และ copy เท่านั้น ห้ามให้มันเปลี่ยนสี ฟอนต์ หรือเลย์เอาต์ของหน้า builder / checkout / admin
