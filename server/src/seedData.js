import { hashPassword, newReferralCode } from './auth.js';
import { DAY_MS } from './plans.js';

// Test data. Every seeded user has the password: test1234
export function buildSeed(now = Date.now()) {
  const pw = () => hashPassword('test1234');
  const used = new Set();
  const users = [
    { id: 'u_asha', name: 'Asha Verma', email: 'asha@test.com', credits: 3, plan: null, planExpiresAt: null },
    { id: 'u_ravi', name: 'Ravi Patel', email: 'ravi@test.com', credits: 0, plan: null, planExpiresAt: null },
    { id: 'u_neha', name: 'Neha Jain', email: 'neha@test.com', credits: 0, plan: 'weekly', planExpiresAt: now - 3 * DAY_MS },
    { id: 'u_kiran', name: 'Kiran Rao', email: 'kiran@test.com', credits: 1, plan: null, planExpiresAt: null },
  ].map((u) => ({
    ...u,
    referralCode: newReferralCode(used),
    referredBy: null,
    referralCount: 0,
    passwordHash: pw(),
    createdAt: now - 30 * DAY_MS,
  }));

  const files = [
    { id: 'f_1001', ownerId: 'u_asha', name: 'resume.pdf', sizeKb: 220, pages: 2 },
    { id: 'f_1002', ownerId: 'u_asha', name: 'salary-slip-oct.pdf', sizeKb: 140, pages: 1 },
    { id: 'f_1003', ownerId: 'u_ravi', name: 'rent-agreement.pdf', sizeKb: 1900, pages: 9 },
    { id: 'f_1004', ownerId: 'u_neha', name: 'marksheet.pdf', sizeKb: 480, pages: 1 },
    { id: 'f_1005', ownerId: 'u_kiran', name: 'invoice-nov.pdf', sizeKb: 90, pages: 1 },
  ];

  const tools = ['compress', 'merge', 'split', 'ocr', 'convert'];
  const jobs = [];
  for (let i = 0; i < 14; i++) {
    jobs.push({
      id: `j_seed${String(i + 1).padStart(2, '0')}`,
      userId: 'u_asha',
      fileId: i % 2 ? 'f_1001' : 'f_1002',
      tool: tools[i % tools.length],
      status: 'done',
      usedCredit: true,
      // job 14 is the newest
      createdAt: now - (14 - i) * 6 * 60 * 60 * 1000,
    });
  }

  return { users, files, jobs, orders: [], payments: [] };
}
