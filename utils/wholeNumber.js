const wholeNumberProblem = ({ name, min, max }) =>
  `${name} must be a whole number from ${min} to ${max}.`;

const readWholeNumber = (raw, { name, min, max, fallback }) => {
  const value = String(raw ?? "").trim();
  if (value === "") return { value: fallback, problem: null };
  const number = Number(value);
  if (/^\d+$/.test(value) && number >= min && number <= max)
    return { value: number, problem: null };
  return { value: fallback, problem: wholeNumberProblem({ name, min, max }) };
};

module.exports = { readWholeNumber, wholeNumberProblem };
