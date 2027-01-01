import { describe, expect, it } from "vitest";
import {
  FOLDER_SORTS,
  inFolderFileOrder,
  isFolderSort,
  sortFolders,
} from "@/lib/storage/file-order";

// The folders of a real wedding project, in the order the database happened to return them.
const folders = [
  { id: "a", name: "4-Haldi", created_at: "2026-12-06T10:00:00Z" },
  { id: "b", name: "3- Bride", created_at: "2026-12-06T09:00:00Z" },
  { id: "c", name: "8- Reception", created_at: "2027-01-02T08:00:00Z" },
  { id: "d", name: "5- Sangeet", created_at: "2026-12-14T08:00:00Z" },
  { id: "e", name: "6- Pradhanam", created_at: "2026-12-15T08:00:00Z" },
  { id: "f", name: "7- Wedding", created_at: "2026-12-23T08:00:00Z" },
];
const names = (rows: { name: string }[]) => rows.map((r) => r.name);

describe("sortFolders", () => {
  it("lists folders by name with numbers in sequence by default", () => {
    expect(names(sortFolders(folders))).toEqual([
      "3- Bride",
      "4-Haldi",
      "5- Sangeet",
      "6- Pradhanam",
      "7- Wedding",
      "8- Reception",
    ]);
  });

  it("puts 10 after 9, not after 1", () => {
    const rows = ["10- Vidaai", "2- Mehendi", "9- Reception", "1- Haldi"].map((name, i) => ({
      id: String(i),
      name,
    }));
    expect(names(sortFolders(rows))).toEqual([
      "1- Haldi",
      "2- Mehendi",
      "9- Reception",
      "10- Vidaai",
    ]);
  });

  it("sorts plain names alphabetically, ignoring case", () => {
    const rows = ["wedding", "Bride", "haldi", "Groom"].map((name, i) => ({ id: String(i), name }));
    expect(names(sortFolders(rows))).toEqual(["Bride", "Groom", "haldi", "wedding"]);
  });

  it("reverses the name order for Z → A", () => {
    expect(names(sortFolders(folders, "name-desc"))).toEqual([
      "8- Reception",
      "7- Wedding",
      "6- Pradhanam",
      "5- Sangeet",
      "4-Haldi",
      "3- Bride",
    ]);
  });

  it("sorts by creation date, newest or oldest first", () => {
    expect(names(sortFolders(folders, "newest"))[0]).toBe("8- Reception");
    expect(names(sortFolders(folders, "oldest"))).toEqual([
      "3- Bride",
      "4-Haldi",
      "5- Sangeet",
      "6- Pradhanam",
      "7- Wedding",
      "8- Reception",
    ]);
  });

  it("keeps folders with the same name and date in a stable order", () => {
    const twins = [
      { id: "z", name: "Haldi", created_at: "2026-12-06" },
      { id: "y", name: "Haldi", created_at: "2026-12-06" },
    ];
    expect(sortFolders(twins).map((r) => r.id)).toEqual(["y", "z"]);
    expect(sortFolders([...twins].reverse()).map((r) => r.id)).toEqual(["y", "z"]);
  });

  it("does not change the list it was given", () => {
    const copy = [...folders];
    sortFolders(folders, "newest");
    expect(folders).toEqual(copy);
  });

  it("handles folders with no name", () => {
    const rows = [
      { id: "1", name: "2- Haldi" },
      { id: "2", name: null },
    ];
    expect(sortFolders(rows).map((r) => r.id)).toEqual(["2", "1"]);
  });
});

describe("isFolderSort", () => {
  it("accepts only the known sort choices", () => {
    for (const o of FOLDER_SORTS) expect(isFolderSort(o.value)).toBe(true);
    expect(isFolderSort("size")).toBe(false);
    expect(isFolderSort(null)).toBe(false);
  });
});

describe("inFolderFileOrder", () => {
  it("still groups photos folder by folder in name order", () => {
    const rows = [
      { id: "p1", album_id: "c", original_name: "DSC_0001.jpg" },
      { id: "p2", album_id: "b", original_name: "DSC_0002.jpg" },
      { id: "p3", album_id: "b", original_name: "DSC_0001.jpg" },
      { id: "p4", album_id: "a", original_name: "DSC_0001.jpg" },
    ];
    expect(inFolderFileOrder(rows, folders).map((r) => r.id)).toEqual(["p3", "p2", "p4", "p1"]);
  });
});
