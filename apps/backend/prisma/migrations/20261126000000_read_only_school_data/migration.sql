-- School data comes only from the School's source: the permissions to write it are removed.
DELETE FROM role_permissions
WHERE permission_id IN (SELECT id FROM permissions WHERE code IN ('student.create', 'student.update', 'student.delete', 'student.import', 'grade.import', 'decision.create', 'decision.update', 'decision.delete', 'decision.import', 'fee_policy.create', 'fee_policy.update', 'fee_policy.delete', 'fee_policy.import', 'class.manage'));

DELETE FROM permissions WHERE code IN ('student.create', 'student.update', 'student.delete', 'student.import', 'grade.import', 'decision.create', 'decision.update', 'decision.delete', 'decision.import', 'fee_policy.create', 'fee_policy.update', 'fee_policy.delete', 'fee_policy.import', 'class.manage');

UPDATE permissions SET name = 'Chốt điểm học kỳ' WHERE code = 'academic_term.manage';
