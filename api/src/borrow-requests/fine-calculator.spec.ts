import { calculateFine } from "./fine-calculator";

describe("calculateFine", () => {
  const ratePerDay = 20;

  it("returns zero for an on-time return", () => {
    const dueDate = new Date("2026-12-10T00:00:00.000Z");
    const returnDate = new Date("2026-12-10T00:00:00.000Z");

    expect(calculateFine(dueDate, returnDate, ratePerDay)).toBe(0);
  });

  it("calculates the fine for a late return", () => {
    const dueDate = new Date("2026-12-10T00:00:00.000Z");
    const returnDate = new Date("2026-12-15T00:00:00.000Z");

    expect(calculateFine(dueDate, returnDate, ratePerDay)).toBe(100);
  });

  it("returns zero when the book is returned before the due date", () => {
    const dueDate = new Date("2026-12-10T00:00:00.000Z");
    const returnDate = new Date("2026-12-08T00:00:00.000Z");

    expect(calculateFine(dueDate, returnDate, ratePerDay)).toBe(0);
  });
});
