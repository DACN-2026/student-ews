import assert from "node:assert/strict";
import test from "node:test";
import { admissionYear, buildTermSignals, leaveEndOrdinal, mainTermLabel, mainTermOrdinal, programTermNumber, signalLevel, termForecast,
  type TermSignalInput, weakConductStreak } from "../lib/academic-timeline/term-signals";

const at = (academicYearCode: string, termOrder: number) => mainTermOrdinal({ academicYearCode, termOrder });

test("main terms are numbered continuously and summer counts as the next first term", () => {
  assert.equal(at("2026-2027", 1) - at("2025-2026", 2), 1);
  assert.equal(at("2025-2026", 3), at("2026-2027", 1));
  assert.equal(mainTermLabel(at("2025-2026", 2)), "HK02 2025-2026");
  assert.equal(mainTermLabel(at("2026-2027", 1)), "HK01 2026-2027");
});

test("the admission year comes from the progress cohort, else from the cohort name", () => {
  assert.equal(admissionYear({ cohortName: "Khóa 46 (2022 - 2026)", progressCohortCode: null }), 2022);
  assert.equal(admissionYear({ cohortName: "Khóa 46 (2022 - 2026)", progressCohortCode: "K47" }), 2023);
  assert.equal(admissionYear({ cohortName: "Khóa 46", progressCohortCode: null }), null);
  assert.equal(admissionYear({ cohortName: null, progressCohortCode: null }), null);
  assert.equal(programTermNumber(2022, { academicYearCode: "2026-2027", termOrder: 1 }), 9);
  assert.equal(programTermNumber(2025, { academicYearCode: "2026-2027", termOrder: 1 }), 3);
});

test("the last approved leave term is read from the decision text", () => {
  const end = (fullText: string, fromYear = "2024-2025", fromTerm = 1) => leaveEndOrdinal({ fullText, fromYear, fromTerm });
  // "=>" names the return semester; the stated number of semesters decides.
  assert.equal(end("Nghỉ học tạm thời(HK2, 2025-2026 => HK2, 2026-2027) (Nghỉ 2 học kỳ)", "2025-2026", 2), at("2026-2027", 1));
  assert.equal(end("Nghỉ học tạm thời (HK1, 2024-2025 đến hết HK2, 2024-2025)"), at("2024-2025", 2));
  assert.equal(end("Nghỉ học tạm thời NH 2024-2025"), at("2024-2025", 2));
  assert.equal(end("Nghỉ học tạm thời HK1, 2024-2025; HK2, 2024-2025"), at("2024-2025", 2));
  assert.equal(end("Nghỉ học tạm thời HK1, 2024-2025"), at("2024-2025", 1));
  // A leave ending with the summer term is over when the next first term starts.
  assert.equal(end("Nghỉ học tạm thời (HK2, 2024-2025 đến hết HK3, 2024-2025)"), at("2024-2025", 2));
  assert.equal(end("Nghỉ học tạm thời (HK1, 2024-2025 đến HK1, 2025-2026)"), null);
  assert.equal(end("Nghỉ học tạm thời (HK1, 2024-2025 => HK1, 2025-2026)"), null);
  assert.equal(end("Nghỉ học tạm thời"), null);
});

test("weak conduct counts only an unbroken run ending at the latest recognised term", () => {
  const terms = ["a", "b", "c"].map(id => ({ id, label: id }));
  const streak = (scores: Record<string, number>) => weakConductStreak(terms, new Map(Object.entries(scores))).map(item => item.score);
  assert.deepEqual(streak({ a: 90, b: 42, c: 34 }), [42, 34]);
  assert.deepEqual(streak({ a: 49, b: 42, c: 34 }), [49, 42, 34]);
  assert.deepEqual(streak({ a: 40, c: 38 }), []);
  assert.deepEqual(streak({ b: 50, c: 38 }), []);
  assert.deepEqual(streak({ a: 40, b: 38 }), []);
});

test("forecast says how many more failed credits cross each line", () => {
  assert.equal(termForecast({ registeredCredits: 17, debtCredits: 18 }).failHalfFrom, 9);
  assert.equal(termForecast({ registeredCredits: 16, debtCredits: 18 }).failHalfFrom, 9);
  assert.equal(termForecast({ registeredCredits: 0, debtCredits: null }).failHalfFrom, null);
  assert.equal(termForecast({ registeredCredits: 17, debtCredits: 18 }).debtOver24From, 7);
  assert.equal(termForecast({ registeredCredits: 17, debtCredits: 24 }).debtOver24From, 1);
  assert.equal(termForecast({ registeredCredits: 17, debtCredits: 25 }).debtOver24From, null);
  assert.equal(termForecast({ registeredCredits: 17, debtCredits: null }).debtOver24From, null);
});

const course = (code: string, credits: number, takenBefore = false) => ({ code, credits, takenBefore });
const load = (...credits: number[]) => credits.map((value, index) => course("M" + index, value));
const base: TermSignalInput = {
  termLabel: "HK01 2026-2027", isSummer: false, previousMainTermLabel: "HK02 2025-2026",
  suspended: false, leave: null, onLeaveThisTerm: false, previousTermExcused: false, registrationsOpen: true,
  courses: load(6, 6, 6), previousCourseCount: 5, finalTerm: false, sequence: null, conductStreak: [], debt: null, debtWatchFrom: 13,
};
const signals = (over: Partial<TermSignalInput> = {}) => buildTermSignals({ ...base, ...over });
const codes = (over: Partial<TermSignalInput> = {}) => signals(over).map(signal => signal.code);
const text = (code: string, over: Partial<TermSignalInput>) => signals(over).find(signal => signal.code === code)?.text ?? "";
const chain = (over: Partial<NonNullable<TermSignalInput["sequence"]>> = {}): NonNullable<TermSignalInput["sequence"]> => ({
  official: 2, provisional: 1, level: 3, status: "DISMISSAL_RISK", insufficientTermIds: [], lastIssuedTermId: "t",
  endTermOutcome: "BREACHED", terms: [], threshold: 2, ...over });
const owed = (count: number) => Array.from({ length: count }, (_, index) => ({ code: "N" + index, name: "Môn " + index }));

test("an ordinary term raises nothing", () => {
  assert.deepEqual(codes(), []);
});

test("credit limits apply to main terms before the final one", () => {
  assert.deepEqual(codes({ courses: load(9, 6) }), []);
  assert.deepEqual(codes({ courses: load(15, 10) }), []);
  assert.deepEqual(codes({ courses: load(8, 6) }), ["UNDER_MIN"]);
  assert.deepEqual(codes({ courses: load(20, 6) }), ["OVER_MAX"]);
  assert.equal(text("UNDER_MIN", { courses: load(8, 6) }), "Đăng ký 14 tín chỉ, dưới mức tối thiểu 15");
  assert.equal(text("OVER_MAX", { courses: load(20, 6) }), "Đăng ký 26 tín chỉ, trên mức tối đa 25");
  for (const finalTerm of [true, null]) {
    assert.deepEqual(codes({ courses: load(8, 6), finalTerm }), []);
    assert.deepEqual(codes({ courses: load(20, 6), finalTerm }), []);
  }
  // A course listed twice counts once.
  assert.deepEqual(codes({ courses: [course("A", 3), course("A", 3), course("B", 11)] }), ["UNDER_MIN"]);
});

test("summer terms have only a ceiling, higher when every course is repeated", () => {
  const summer = (courses: TermSignalInput["courses"]) => ({ isSummer: true, courses });
  assert.deepEqual(codes(summer([course("A", 6), course("B", 6)])), []);
  assert.deepEqual(codes(summer([course("A", 7, true), course("B", 6)])), ["OVER_MAX"]);
  assert.match(text("OVER_MAX", summer([course("A", 7, true), course("B", 6)])), /tối đa 12$/);
  assert.deepEqual(codes(summer([course("A", 8, true), course("B", 8, true)])), []);
  assert.deepEqual(codes(summer([course("A", 9, true), course("B", 8, true)])), ["OVER_MAX"]);
  assert.match(text("OVER_MAX", summer([course("A", 9, true), course("B", 8, true)])), /tối đa 16$/);
  assert.deepEqual(codes(summer([])), []);
});

test("a missing registration is reported, two in a row more urgently", () => {
  assert.deepEqual(codes({ courses: [] }), ["NO_REGISTRATION"]);
  assert.equal(text("NO_REGISTRATION", { courses: [] }), "Chưa ghi nhận đăng ký học phần ở HK01 2026-2027");
  assert.deepEqual(codes({ courses: [], previousCourseCount: 0 }), ["NO_REGISTRATION_TWO_TERMS"]);
  assert.equal(text("NO_REGISTRATION_TWO_TERMS", { courses: [], previousCourseCount: 0 }),
    "Chưa ghi nhận đăng ký hai học kỳ chính liền: HK02 2025-2026, HK01 2026-2027 — cần xác minh, có thể thuộc diện buộc thôi học (Thông báo 1270)");
  assert.deepEqual(codes({ courses: [], previousCourseCount: 0, previousTermExcused: true }), ["NO_REGISTRATION"]);
  assert.deepEqual(codes({ courses: [], previousCourseCount: 0, previousMainTermLabel: null }), ["NO_REGISTRATION"]);
});

test("nothing is claimed about registrations before the term has any", () => {
  assert.deepEqual(codes({ registrationsOpen: false, courses: [], previousCourseCount: 0,
    debt: { credits: 6, unregistered: owed(2) } }), []);
});

test("approved leave silences registration signals", () => {
  assert.deepEqual(codes({ onLeaveThisTerm: true, courses: [], previousCourseCount: 0, debt: { credits: 6, unregistered: owed(2) } }), []);
});

test("a suspended student only gets the leave signals", () => {
  const suspended: Partial<TermSignalInput> = { suspended: true, courses: [], sequence: chain(),
    conductStreak: [{ label: "a", score: 40 }, { label: "b", score: 30 }], debt: { credits: 30, unregistered: owed(2) } };
  const expired: Partial<TermSignalInput> = { ...suspended, leave: { state: "EXPIRED", lastTermLabel: "HK02 2025-2026" } };
  assert.deepEqual(codes(expired), ["LEAVE_EXPIRED"]);
  assert.equal(text("LEAVE_EXPIRED", expired), "Hết hạn nghỉ sau HK02 2025-2026, chưa có quyết định tiếp nhận học lại");
  assert.deepEqual(codes({ ...suspended, leave: { state: "CHECK" } }), ["LEAVE_CHECK"]);
  assert.deepEqual(codes(suspended), []);
});

test("the warning chain is worded like the profile card", () => {
  assert.equal(text("CHAIN_DISMISSAL", { sequence: chain() }), "Chuỗi cảnh báo: 2 lần theo quyết định + 1 dự kiến — cần xét thôi học theo Thông báo 1270 (chưa phải quyết định thôi học)");
  assert.equal(text("CHAIN_DISMISSAL", { sequence: chain({ official: 1, level: 2 }) }),
    "Chuỗi cảnh báo: 1 lần theo quyết định + 1 dự kiến — có thể bị xét thôi học theo Thông báo 1270 (chưa phải quyết định thôi học)");
  assert.equal(text("CHAIN_DISMISSAL", { sequence: chain({ official: 3, provisional: 0, level: 3, threshold: 3 }) }),
    "Chuỗi cảnh báo: 3 lần theo quyết định — cần xét thôi học theo Quyết định 600 (chưa phải quyết định thôi học)");
  assert.equal(text("CHAIN_ATTENTION", { sequence: chain({ official: 2, provisional: 0, level: 2, status: "ATTENTION", insufficientTermIds: ["x"], threshold: 3 }) }),
    "Chuỗi cảnh báo: 2 lần theo quyết định (còn kỳ chưa đủ căn cứ)");
  assert.equal(text("CHAIN_ATTENTION", { sequence: chain({ official: 2, provisional: 1, level: 2, status: "ATTENTION", threshold: 3 }) }),
    "Chuỗi cảnh báo: 2 lần theo quyết định; 1 dự kiến chưa cộng dồn");
  assert.deepEqual(codes({ sequence: chain({ official: 0, level: 1, status: "NONE" }) }), []);
});

test("weak conduct lists the terms and scores", () => {
  const conductStreak = [{ label: "HK01 2025-2026", score: 42 }, { label: "HK02 2025-2026", score: 38 }];
  assert.equal(text("CONDUCT_WEAK", { conductStreak }), "Rèn luyện yếu, kém 2 học kỳ liền: HK01 2025-2026 (42), HK02 2025-2026 (38)");
});

test("debt signals start at the watch line and name what is not registered again", () => {
  const debt = (credits: number, count = 0) => ({ debt: { credits, unregistered: owed(count) } });
  assert.deepEqual(codes(debt(12)), []);
  assert.equal(text("DEBT_NEAR_LIMIT", debt(13)), "Đang nợ 13 tín chỉ; không đạt thêm 12 tín chỉ thì nợ trên 24");
  assert.equal(text("DEBT_NEAR_LIMIT", debt(25)), "Đang nợ 25 tín chỉ, đã trên 24");
  assert.equal(text("DEBT_NOT_REGISTERED", debt(6, 2)), "Chưa đăng ký lại 2 học phần còn nợ: Môn 0 (N0), Môn 1 (N1)");
  assert.match(text("DEBT_NOT_REGISTERED", debt(12, 4)), /và 1 học phần khác$/);
  // The sentence names three; the whole list travels with it so each can be checked.
  assert.deepEqual(signals(debt(12, 5)).find(signal => signal.code === "DEBT_NOT_REGISTERED")?.courses, owed(5));
  assert.equal("courses" in signals(debt(13)).find(signal => signal.code === "DEBT_NEAR_LIMIT")!, false);
});

test("the line over 24 is stated only when this term's other courses can reach it", () => {
  const near = (over: Partial<TermSignalInput>, newCredits?: number) => text("DEBT_NEAR_LIMIT", { ...over, debt: { credits: 23, unregistered: [], newCredits } });
  assert.equal(near({ courses: [] }), "Đang nợ 23 tín chỉ");
  assert.equal(near({ onLeaveThisTerm: true, courses: [] }), "Đang nợ 23 tín chỉ");
  // Failing a course already owed adds no debt.
  assert.equal(near({}, 0), "Đang nợ 23 tín chỉ");
  assert.equal(near({}, 1), "Đang nợ 23 tín chỉ");
  assert.equal(near({}, 6), "Đang nợ 23 tín chỉ; không đạt thêm 2 tín chỉ ở môn chưa nợ thì nợ trên 24");
  assert.equal(termForecast({ registeredCredits: 15, debtCredits: 23, newCredits: 1 }).debtOver24From, null);
  assert.equal(termForecast({ registeredCredits: 15, debtCredits: 23, newCredits: 2 }).debtOver24From, 2);
});

test("signals are ordered by urgency and the student takes the highest level", () => {
  const mixed = signals({ courses: load(8, 6), conductStreak: [{ label: "a", score: 40 }, { label: "b", score: 30 }] });
  assert.deepEqual(mixed.map(signal => [signal.code, signal.level]), [["CONDUCT_WEAK", "ATTENTION"], ["UNDER_MIN", "NOTE"]]);
  assert.equal(signalLevel(mixed), "ATTENTION");
  assert.equal(signalLevel([]), null);
  assert.equal(signalLevel(signals({ sequence: chain(), courses: load(8, 6) })), "URGENT");
});
