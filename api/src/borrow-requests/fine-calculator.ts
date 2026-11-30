export function calculateFine(
  dueDate: Date,
  returnDate: Date,
  ratePerDay: number,
): number {
  if (
    !Number.isFinite(dueDate.getTime()) ||
    !Number.isFinite(returnDate.getTime())
  ) {
    throw new Error("Invalid date provided");
  }

  if (!Number.isFinite(ratePerDay) || ratePerDay < 0) {
    throw new Error("Rate per day must be a non-negative number");
  }

  const dueDay = Date.UTC(
    dueDate.getUTCFullYear(),
    dueDate.getUTCMonth(),
    dueDate.getUTCDate(),
  );

  const returnedDay = Date.UTC(
    returnDate.getUTCFullYear(),
    returnDate.getUTCMonth(),
    returnDate.getUTCDate(),
  );

  const millisecondsPerDay = 24 * 60 * 60 * 1000;

  const overdueDays = Math.max(
    0,
    Math.floor((returnedDay - dueDay) / millisecondsPerDay),
  );

  return overdueDays * ratePerDay;
}
