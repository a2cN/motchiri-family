// やることの URL。画面が文字列で URL を作らない。末尾スラッシュ(静的書き出し)。
export const choresHref = "/chores/";
export const choreNewHref = "/chores/new/";
export const choreEditHref = (id: string): string => `/chores/edit/?id=${encodeURIComponent(id)}`;
export const notesHref = "/chores/notes/";
export const noteNewHref = "/chores/note-new/";
export const noteEditHref = (id: string): string => `/chores/note-edit/?id=${encodeURIComponent(id)}`;
export const archiveHref = "/chores/archive/";
