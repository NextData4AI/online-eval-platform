import { describe, expect, it } from 'vitest';
import { canSample, canReviewAssigned, ROLE_LABELS } from '@/lib/eval-access';
describe('产品运营权限', () => {
 it('产品运营 admin 可以抽样分配', () => { expect(canSample('admin')).toBe(true); });
 it('产品运营不能抽样分配', () => { expect(canSample('user')).toBe(false); expect(canSample(null)).toBe(false); });
 it('产品运营仅填写自己的个人队列', () => { expect(canReviewAssigned('user', 'operator-a', 'operator-a')).toBe(true); expect(canReviewAssigned('user', 'operator-a', 'operator-b')).toBe(false); expect(canReviewAssigned('user', 'operator-a', null)).toBe(false); });
 it('管理员不代替产品运营标注', () => { expect(canReviewAssigned('admin', 'admin-a', 'admin-a')).toBe(false); });
});
