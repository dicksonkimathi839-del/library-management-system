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

  it("rejects an invalid due date", () => {
    expect(() =>
      calculateFine(new Date("invalid"), new Date(), 20),
    ).toThrow("Invalid date provided");
  });

  it("rejects an invalid return date", () => {
    expect(() =>
      calculateFine(new Date(), new Date("invalid"), 20),
    ).toThrow("Invalid date provided");
  });

  it("rejects a negative daily fine rate", () => {
    expect(() =>
      calculateFine(new Date(), new Date(), -10),
    ).toThrow("Rate per day must be a non-negative number");
  });

  it("rejects a NaN daily fine rate", () => {
    expect(() =>
      calculateFine(new Date(), new Date(), NaN),
    ).toThrow("Rate per day must be a non-negative number");
  });

  it("rejects an infinite daily fine rate", () => {
    expect(() =>
      calculateFine(new Date(), new Date(), Infinity),
    ).toThrow("Rate per day must be a non-negative number");
  });
