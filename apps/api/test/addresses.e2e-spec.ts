import type { Address, ApiError, CreateAddressRequest } from '@bloom-builder/shared';
import request from 'supertest';
import {
  bearer,
  closeTestApp,
  createTestApp,
  registerUser,
  type SignedIn,
  type TestContext,
} from './utils/test-app';

const pathumThani: Partial<CreateAddressRequest> = {
  province: 'pathum_thani',
  district: 'อำเภอคลองหลวง',
  subdistrict: 'ตำบลคลองหนึ่ง',
  postcode: '12120',
};

const address: CreateAddressRequest = {
  label: 'Home',
  recipientName: 'Somchai',
  recipientPhone: '0812345678',
  line1: '99/1 ซอยสุขุมวิท 21',
  subdistrict: 'แขวงคลองเตยเหนือ',
  district: 'เขตวัฒนา',
  province: 'bangkok',
  postcode: '10110',
};

function defaultLabels(list: Address[]): string[] {
  return list.filter((a) => a.isDefault).map((a) => a.label);
}

describe('/me/addresses (e2e)', () => {
  let ctx: TestContext;
  let user: SignedIn;
  const http = () => request(ctx.app.getHttpServer());
  const create = (body: Partial<CreateAddressRequest>, who: SignedIn = user) =>
    http()
      .post('/me/addresses')
      .set(bearer(who.accessToken))
      .send({ ...address, ...body });

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  beforeEach(async () => {
    user = await registerUser(ctx);
  });

  afterAll(async () => {
    await closeTestApp(ctx);
  });

  it('requires authentication', async () => {
    await http().get('/me/addresses').expect(401);
  });

  it('makes the first address the default and keeps exactly one default', async () => {
    const first = (await create({ label: 'A' }).expect(201)).body as Address[];
    expect(defaultLabels(first)).toEqual(['A']);

    const second = (await create({ label: 'B', ...pathumThani }).expect(201)).body as Address[];
    expect(second).toHaveLength(2);
    expect(defaultLabels(second)).toEqual(['A']);

    const third = (await create({ label: 'C', isDefault: true }).expect(201)).body as Address[];
    expect(defaultLabels(third)).toEqual(['C']);
    expect(third[0]?.label).toBe('C'); // default first
  });

  it('POST /:id/default switches the default', async () => {
    await create({ label: 'A' }).expect(201);
    const list = (await create({ label: 'B' }).expect(201)).body as Address[];
    const b = list.find((a) => a.label === 'B')!;

    const res = await http()
      .post(`/me/addresses/${b.id}/default`)
      .set(bearer(user.accessToken))
      .expect(200);
    expect(defaultLabels(res.body as Address[])).toEqual(['B']);
  });

  it('deleting the default moves it to a remaining address', async () => {
    await create({ label: 'A' }).expect(201);
    await create({ label: 'B' }).expect(201);
    const list = (await http().get('/me/addresses').set(bearer(user.accessToken)).expect(200))
      .body as Address[];
    const a = list.find((x) => x.label === 'A')!;
    expect(a.isDefault).toBe(true);

    const after = (
      await http().delete(`/me/addresses/${a.id}`).set(bearer(user.accessToken)).expect(200)
    ).body as Address[];
    expect(after.map((x) => x.label)).toEqual(['B']);
    expect(defaultLabels(after)).toEqual(['B']);

    const empty = (
      await http().delete(`/me/addresses/${after[0]!.id}`).set(bearer(user.accessToken)).expect(200)
    ).body as Address[];
    expect(empty).toEqual([]);
  });

  it('PATCH updates fields and cannot touch isDefault', async () => {
    const [a] = (await create({ label: 'A' }).expect(201)).body as Address[];
    const res = await http()
      .patch(`/me/addresses/${a!.id}`)
      .set(bearer(user.accessToken))
      .send({ label: 'Office', note: 'Front desk' })
      .expect(200);
    expect((res.body as Address[])[0]).toMatchObject({
      label: 'Office',
      note: 'Front desk',
      isDefault: true,
    });

    await http()
      .patch(`/me/addresses/${a!.id}`)
      .set(bearer(user.accessToken))
      .send({ isDefault: false })
      .expect(400);
  });

  // Province keys are exact (trimmed, case-sensitive): 'Bangkok' is not 'bangkok'.
  it.each(['chiang_mai', 'nonthaburi', 'Bangkok '])(
    'rejects province %p with 400 ADDRESS_PROVINCE_NOT_SERVED',
    async (province) => {
      const res = await create({ province }).expect(400);
      const body = res.body as ApiError & { details: { path: string; code?: string }[] };
      expect(body.code).toBe('ADDRESS_PROVINCE_NOT_SERVED');
      expect(body.details).toEqual([
        expect.objectContaining({ path: 'province', code: 'ADDRESS_PROVINCE_NOT_SERVED' }),
      ]);
    },
  );

  it('also rejects an unserved province on PATCH', async () => {
    const [a] = (await create({}).expect(201)).body as Address[];
    const res = await http()
      .patch(`/me/addresses/${a!.id}`)
      .set(bearer(user.accessToken))
      .send({ province: 'phuket' })
      .expect(400);
    expect((res.body as ApiError).code).toBe('ADDRESS_PROVINCE_NOT_SERVED');
  });

  it('rejects a district outside the province with 400 ADDRESS_OUT_OF_AREA', async () => {
    const res = await create({ province: 'pathum_thani' }).expect(400);
    const body = res.body as ApiError & { details: { path: string; code?: string }[] };
    expect(body.code).toBe('ADDRESS_OUT_OF_AREA');
    expect(body.details).toEqual([
      expect.objectContaining({ path: 'district', code: 'ADDRESS_OUT_OF_AREA' }),
    ]);
  });

  it('rejects a subdistrict outside the district with 400 ADDRESS_OUT_OF_AREA', async () => {
    const res = await create({ subdistrict: 'แขวงคลองตัน' }).expect(400);
    const body = res.body as ApiError & { details: { path: string; code?: string }[] };
    expect(body.code).toBe('ADDRESS_OUT_OF_AREA');
    expect(body.details).toEqual([
      expect.objectContaining({ path: 'subdistrict', code: 'ADDRESS_OUT_OF_AREA' }),
    ]);
  });

  it('checks the merged address on PATCH and accepts a full move', async () => {
    const [a] = (await create({}).expect(201)).body as Address[];
    const patch = (body: Partial<CreateAddressRequest>) =>
      http().patch(`/me/addresses/${a!.id}`).set(bearer(user.accessToken)).send(body);

    const res = await patch({ province: 'pathum_thani' }).expect(400);
    expect((res.body as ApiError).code).toBe('ADDRESS_OUT_OF_AREA');

    const moved = (await patch(pathumThani).expect(200)).body as Address[];
    expect(moved[0]).toMatchObject(pathumThani);
  });

  it('uses VALIDATION_ERROR for other field problems', async () => {
    const res = await create({ postcode: '123', recipientPhone: '12' }).expect(400);
    expect((res.body as ApiError).code).toBe('VALIDATION_ERROR');
  });

  it("cannot see or change another user's address", async () => {
    const [a] = (await create({}).expect(201)).body as Address[];
    const other = await registerUser(ctx);
    await http().get(`/me/addresses/${a!.id}`).set(bearer(other.accessToken)).expect(404);
    await http().delete(`/me/addresses/${a!.id}`).set(bearer(other.accessToken)).expect(404);
    await http().post(`/me/addresses/${a!.id}/default`).set(bearer(other.accessToken)).expect(404);
    await http().get('/me/addresses/not-an-id').set(bearer(user.accessToken)).expect(404);
  });

  it('keeps one default when several first addresses are created concurrently', async () => {
    await Promise.all(['A', 'B', 'C', 'D'].map((label) => create({ label }).expect(201)));
    const list = (await http().get('/me/addresses').set(bearer(user.accessToken)).expect(200))
      .body as Address[];
    expect(list).toHaveLength(4);
    expect(defaultLabels(list)).toHaveLength(1);
  });
});
