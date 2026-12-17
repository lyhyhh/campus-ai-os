declare module "node:sqlite" {
  export class DatabaseSync {
    constructor(path: string)
    exec(sql: string): void
    prepare(sql: string): SqliteStatement
  }

  interface SqliteStatement {
    run(...params: Array<string | number | null>): { changes: number }
    all(...params: Array<string | number | null>): unknown[]
    get(...params: Array<string | number | null>): unknown
  }
}
