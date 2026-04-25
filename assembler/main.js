const asmFileInput = document.getElementById("asmFileInput");
const expectedHackInput = document.getElementById("expectedHackInput");
const assembleButton = document.getElementById("assembleButton");
const downloadHackLink = document.getElementById("downloadHackLink");
const diffSection = document.getElementById("diffSection");
const diffTableBody = document.getElementById("diffTableBody");

let asmSourceCode = "";
let sourceBaseName = "program";
let downloadUrl = "";

const DEST_MAP = {
  null: "000",
  M: "001",
  D: "010",
  MD: "011",
  A: "100",
  AM: "101",
  AD: "110",
  AMD: "111",
};

const JUMP_MAP = {
  "": "000",
  null: "000",
  JGT: "001",
  JEQ: "010",
  JGE: "011",
  JLT: "100",
  JNE: "101",
  JLE: "110",
  JMP: "111",
};

const COMP_MAP = {
  "0": "0101010",
  "1": "0111111",
  "-1": "0111010",
  D: "0001100",
  A: "0110000",
  M: "1110000",
  "!D": "0001101",
  "!A": "0110001",
  "!M": "1110001",
  "-D": "0001111",
  "-A": "0110011",
  "-M": "1110011",
  "D+1": "0011111",
  "A+1": "0110111",
  "M+1": "1110111",
  "D-1": "0001110",
  "A-1": "0110010",
  "M-1": "1110010",
  "D+A": "0000010",
  "D+M": "1000010",
  "D-A": "0010011",
  "D-M": "1010011",
  "A-D": "0000111",
  "M-D": "1000111",
  "D&A": "0000000",
  "D&M": "1000000",
  "D|A": "0010101",
  "D|M": "1010101",
};

const PREDEFINED_SYMBOLS_MAP = {
  SP: 0,
  LCL: 1,
  ARG: 2,
  THIS: 3,
  THAT: 4,
  R0: 0,
  R1: 1,
  R2: 2,
  R3: 3,
  R4: 4,
  R5: 5,
  R6: 6,
  R7: 7,
  R8: 8,
  R9: 9,
  R10: 10,
  R11: 11,
  R12: 12,
  R13: 13,
  R14: 14,
  R15: 15,
  SCREEN: 16384,
  KBD: 24576,
};

const resetDiffView = () => {
  diffTableBody.replaceChildren();
  diffSection.hidden = true;
};

const renderDiff = (generatedText, expectedText) => {
  const generatedLines = generatedText.split(/\r?\n/);
  const expectedLines = expectedText.split(/\r?\n/);
  const maxLength = Math.max(generatedLines.length, expectedLines.length);

  diffTableBody.replaceChildren();

  for (let i = 0; i < maxLength; i += 1) {
    const generatedLine = generatedLines[i] ?? "";
    const expectedLine = expectedLines[i] ?? "";

    const row = document.createElement("tr");

    if (!generatedLine || !expectedLine) {
      row.className = "diff-missing";
    } else if (generatedLine === expectedLine) {
      row.className = "diff-same";
    } else {
      row.className = "diff-mismatch";
    }

    const lineNumberCell = document.createElement("td");
    lineNumberCell.textContent = String(i + 1);

    const generatedCell = document.createElement("td");
    generatedCell.textContent = generatedLine;

    const expectedCell = document.createElement("td");
    expectedCell.textContent = expectedLine;

    row.append(lineNumberCell, generatedCell, expectedCell);
    diffTableBody.append(row);
  }

  diffSection.hidden = false;
};

const readFileAsText = file =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("Ошибка чтения файла"));

    reader.readAsText(file, "utf-8");
  });

const onFilePick = async () => {
  const selectedFile = asmFileInput.files?.[0];

  asmSourceCode = "";
  assembleButton.disabled = true;
  downloadHackLink.hidden = true;
  downloadHackLink.removeAttribute("href");
  resetDiffView();

  if (downloadUrl) {
    URL.revokeObjectURL(downloadUrl);
    downloadUrl = "";
  }

  if (!selectedFile) return;

  try {
    asmSourceCode = await readFileAsText(selectedFile);
    sourceBaseName = selectedFile.name.replace(/\.[^.]+$/, "") || "program";
    assembleButton.disabled = false;
  } catch (error) {
    console.error(error);
  }
};

asmFileInput.addEventListener("change", onFilePick);

const to16BitBinary = num => {
  if (!Number.isInteger(num) || num < 0 || num > 65535) {
    throw new Error("Число должно быть целым в диапазоне 0..65535");
  }

  return num.toString(2).padStart(16, "0");
};

const parse = lines => {
  let symbolTable = {
    ...PREDEFINED_SYMBOLS_MAP,
  };

  let nextAvailableAddress = 16;
  const instructionLines = [];

  for (const line of lines) {
    const trimmed = line.trim();

    if (trimmed === "" || trimmed.startsWith("//")) continue;

    if (trimmed.startsWith("(")) {
      const label = trimmed.slice(1, -1);

      symbolTable[label] = instructionLines.length;

      continue;
    }

    instructionLines.push(trimmed);
  }

  const isOnlyNumber = value => /^\d+$/.test(value);

  const hasSymbolTableProperty = value => symbolTable.hasOwnProperty(value);

  const hackLines = instructionLines.map(line => {
    const withoutAt = line.slice(1).trim();

    if (line.startsWith("@")) {
      if (!hasSymbolTableProperty(withoutAt) && !isOnlyNumber(withoutAt)) {
        symbolTable[withoutAt] = nextAvailableAddress;

        nextAvailableAddress += 1;
      }

      if (hasSymbolTableProperty(withoutAt)) {
        return to16BitBinary(symbolTable[withoutAt]);
      }

      if (isOnlyNumber(withoutAt)) {
        return to16BitBinary(Number(withoutAt));
      }
    }

    const [equalsPart, jumpPart = ""] = line.split(";");
    const splitEqualsPart = equalsPart.split("=");
    const [destPart, compPart = "null"] = equalsPart.split("=");

    if (splitEqualsPart.length === 1) {
      return `111${COMP_MAP[destPart]}${DEST_MAP[compPart]}${JUMP_MAP[jumpPart]}`;
    }

    return `111${COMP_MAP[compPart]}${DEST_MAP[destPart]}${JUMP_MAP[jumpPart]}`;
  });

  return hackLines.join("\n");
};

assembleButton.addEventListener("click", async () => {
  if (!asmSourceCode) return;

  const hackOutput = parse(asmSourceCode.split(/\r?\n/));
  const hackBlob = new Blob([hackOutput], { type: "text/plain;charset=utf-8" });

  downloadUrl = URL.createObjectURL(hackBlob);
  downloadHackLink.href = downloadUrl;
  downloadHackLink.download = `${sourceBaseName}.hack`;
  downloadHackLink.hidden = false;

  const expectedFile = expectedHackInput.files?.[0];

  if (!expectedFile) {
    resetDiffView();

    return;
  }

  try {
    const expectedHackOutput = await readFileAsText(expectedFile);

    renderDiff(hackOutput, expectedHackOutput);
  } catch (error) {
    console.error(error);

    resetDiffView();
  }
});
