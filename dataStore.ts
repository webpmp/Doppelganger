import fs from "fs";
import path from "path";

export type RoleType = "user" | "lead" | "admin";

export interface PoCUser {
  id: string;
  name: string;
  role: string;
  roleType?: RoleType;
  teamIds?: string[];
  followedProjectIds?: string[];
  avatarUrl: string;
}

export interface PoCTeam {
  id: string;
  name: string;
  description: string;
  memberIds: string[];
  productIds: string[];
  leadUserIds: string[];
}

export interface PoCProduct {
  id: string;
  name: string;
  description: string;
  leadUserIds: string[];
}

export interface PoCProjectItem {
  id: string;
  title: string;
  summary: string;
  kind: "Top-level Project" | "Workstream" | "Task";
  parentId: string | null;
  visibility: "public" | "private";
  allowedUserIds: string[];
  ownerId: string;
  memberIds?: string[];
  teamIds?: string[];
  productIds?: string[];
  tags: string[];
  updatedAt: string;
}

export interface PoCUpdate {
  id: string;
  projectId: string;
  targetId: string;
  authorId: string;
  content: string;
  mode?: "freeform" | "structured";
  structured?: {
    accomplished?: string;
    blockers?: string;
    next?: string;
  };
  tags: string[];
  createdAt: string;
}

export const PROXIMITY_WEIGHTS = {
  OWNER: 100,
  DIRECT_MEMBER: 90,
  ASSIGNED_WORK: 85,
  FOLLOWED: 70,
  SHARED_TEAM: 55,
  ASSOCIATED_PRODUCT: 35,
  ORG_DISCOVERY: 10,
} as const;

export const ORBIT_RINGS = {
  RING_1_DIRECT: 1,
  RING_2_FOLLOWED_OR_TEAM: 2,
  RING_3_PRODUCT: 3,
  RING_4_DISCOVERY: 4,
} as const;

const DATA_DIR = path.join(process.cwd(), "data");

function readJson<T>(filename: string, fallback: T): T {
  try {
    const filePath = path.join(DATA_DIR, filename);
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, "utf-8");
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(filename: string, data: T): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const filePath = path.join(DATA_DIR, filename);
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf-8");
}

export function listUsers(): PoCUser[] {
  return readJson<PoCUser[]>("users.json", []);
}

export function getUserById(userId: string): PoCUser | undefined {
  return listUsers().find((u) => u.id === userId);
}

export function canAccessItem(item: PoCProjectItem, userId: string): boolean {
  if (item.visibility !== "private") return true;
  if (!userId) return false;
  if (item.ownerId === userId) return true;
  return Array.isArray(item.allowedUserIds) && item.allowedUserIds.includes(userId);
}

export function listAccessibleProjects(userId: string): PoCProjectItem[] {
  const all = readJson<PoCProjectItem[]>("projects.json", []);
  const byId = new Map(all.map((p) => [p.id, p]));

  const isTreeAccessible = (item: PoCProjectItem, seen = new Set<string>()): boolean => {
    if (!canAccessItem(item, userId)) return false;
    if (!item.parentId || seen.has(item.id)) return true;
    seen.add(item.id);
    const parent = byId.get(item.parentId);
    return parent ? isTreeAccessible(parent, seen) : true;
  };

  return all.filter((item) => isTreeAccessible(item));
}

export function createProjectItem(
  input: Omit<PoCProjectItem, "id" | "updatedAt">
): PoCProjectItem {
  const all = readJson<PoCProjectItem[]>("projects.json", []);
  const item: PoCProjectItem = {
    ...input,
    id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    tags: Array.from(new Set((input.tags || []).map((t) => t.trim().toLowerCase()).filter(Boolean))),
    allowedUserIds: Array.from(new Set([...(input.allowedUserIds || []), input.ownerId].filter(Boolean))),
    memberIds: Array.from(new Set([...(input.memberIds || []), input.ownerId].filter(Boolean))),
    teamIds: Array.isArray(input.teamIds) ? input.teamIds : [],
    productIds: Array.isArray(input.productIds) ? input.productIds : [],
    updatedAt: new Date().toISOString(),
  };
  all.push(item);
  writeJson("projects.json", all);
  return item;
}

export function updateProjectItem(
  id: string,
  userId: string,
  patch: Partial<PoCProjectItem>
): PoCProjectItem | null {
  const all = readJson<PoCProjectItem[]>("projects.json", []);
  const idx = all.findIndex((p) => p.id === id);
  if (idx === -1) return null;
  if (!canAccessItem(all[idx], userId)) return null;

  const updated: PoCProjectItem = {
    ...all[idx],
    ...patch,
    id: all[idx].id,
    updatedAt: new Date().toISOString(),
  };
  if (patch.tags) {
    updated.tags = Array.from(new Set(patch.tags.map((t) => t.trim().toLowerCase()).filter(Boolean)));
  }
  all[idx] = updated;
  writeJson("projects.json", all);
  return updated;
}

export function listAccessibleUpdates(userId: string): PoCUpdate[] {
  const accessibleIds = new Set(listAccessibleProjects(userId).map((p) => p.id));
  const all = readJson<PoCUpdate[]>("updates.json", []);
  return all
    .filter((u) => accessibleIds.has(u.projectId) || accessibleIds.has(u.targetId))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function createUpdate(
  input: Omit<PoCUpdate, "id" | "createdAt">
): PoCUpdate {
  const all = readJson<PoCUpdate[]>("updates.json", []);
  const combinedText = [
    input.content || "",
    input.structured?.accomplished || "",
    input.structured?.blockers || "",
    input.structured?.next || "",
  ].join(" ");
  const hashtagMatches = Array.from(combinedText.matchAll(/#([a-zA-Z0-9_-]+)/g)).map((m) =>
    m[1].toLowerCase()
  );
  const mergedTags = Array.from(
    new Set([...(input.tags || []).map((t) => t.trim().toLowerCase()), ...hashtagMatches].filter(Boolean))
  );

  const update: PoCUpdate = {
    ...input,
    id: `upd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    tags: mergedTags,
    createdAt: new Date().toISOString(),
  };
  all.unshift(update);
  writeJson("updates.json", all);
  return update;
}

export function searchWorkspace(
  userId: string,
  params: { q?: string; tag?: string; authorId?: string; projectId?: string }
) {
  const q = (params.q || "").trim().toLowerCase();
  const tag = (params.tag || "").trim().toLowerCase();
  const authorId = (params.authorId || "").trim();
  const projectId = (params.projectId || "").trim();

  const projects = listAccessibleProjects(userId).filter((p) => {
    if (projectId && p.id !== projectId && p.parentId !== projectId) return false;
    if (authorId && p.ownerId !== authorId) return false;
    if (tag && !p.tags.includes(tag)) return false;
    if (q) {
      const hay = `${p.title} ${p.summary} ${p.tags.join(" ")}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const updates = listAccessibleUpdates(userId).filter((u) => {
    if (projectId && u.projectId !== projectId && u.targetId !== projectId) return false;
    if (authorId && u.authorId !== authorId) return false;
    if (tag && !u.tags.includes(tag)) return false;
    if (q) {
      const hay = `${u.content} ${u.structured?.accomplished || ""} ${u.structured?.blockers || ""} ${u.structured?.next || ""} ${u.tags.join(" ")}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return { projects, updates };
}

export function listTeams(): PoCTeam[] {
  return readJson<PoCTeam[]>("teams.json", []);
}

export function createTeam(input: Omit<PoCTeam, "id">): PoCTeam {
  const all = listTeams();
  const team: PoCTeam = {
    ...input,
    id: `team-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    memberIds: Array.isArray(input.memberIds) ? input.memberIds : [],
    productIds: Array.isArray(input.productIds) ? input.productIds : [],
    leadUserIds: Array.isArray(input.leadUserIds) ? input.leadUserIds : [],
  };
  all.push(team);
  writeJson("teams.json", all);
  return team;
}

export function updateTeam(id: string, patch: Partial<PoCTeam>): PoCTeam | null {
  const all = listTeams();
  const idx = all.findIndex((t) => t.id === id);
  if (idx === -1) return null;
  const updated = { ...all[idx], ...patch, id: all[idx].id };
  all[idx] = updated;
  writeJson("teams.json", all);
  return updated;
}

export function listProducts(): PoCProduct[] {
  return readJson<PoCProduct[]>("products.json", []);
}

export function createProduct(input: Omit<PoCProduct, "id">): PoCProduct {
  const all = listProducts();
  const product: PoCProduct = {
    ...input,
    id: `prod-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    leadUserIds: Array.isArray(input.leadUserIds) ? input.leadUserIds : [],
  };
  all.push(product);
  writeJson("products.json", all);
  return product;
}

export function updateProduct(id: string, patch: Partial<PoCProduct>): PoCProduct | null {
  const all = listProducts();
  const idx = all.findIndex((p) => p.id === id);
  if (idx === -1) return null;
  const updated = { ...all[idx], ...patch, id: all[idx].id };
  all[idx] = updated;
  writeJson("products.json", all);
  return updated;
}

export function toggleFollowProject(userId: string, projectId: string): { followed: boolean; user: PoCUser } | null {
  const accessible = listAccessibleProjects(userId);
  if (!accessible.some((p) => p.id === projectId)) return null;

  const users = listUsers();
  const idx = users.findIndex((u) => u.id === userId);
  if (idx === -1) return null;

  const current = users[idx].followedProjectIds || [];
  const exists = current.includes(projectId);
  const next = exists ? current.filter((id) => id !== projectId) : [...current, projectId];
  users[idx] = { ...users[idx], followedProjectIds: next };
  writeJson("users.json", users);
  return { followed: !exists, user: users[idx] };
}

export function computeProximityScore(
  userId: string,
  project: PoCProjectItem,
  allAccessibleProjects: PoCProjectItem[],
  teams: PoCTeam[],
  user?: PoCUser
): { score: number; orbitRing: number; reason: string } {
  const scores: Array<{ score: number; ring: number; reason: string }> = [
    { score: PROXIMITY_WEIGHTS.ORG_DISCOVERY, ring: ORBIT_RINGS.RING_4_DISCOVERY, reason: "Organizational discovery" },
  ];

  if (project.ownerId === userId) {
    scores.push({ score: PROXIMITY_WEIGHTS.OWNER, ring: ORBIT_RINGS.RING_1_DIRECT, reason: "Project owner" });
  }
  if (Array.isArray(project.memberIds) && project.memberIds.includes(userId)) {
    scores.push({ score: PROXIMITY_WEIGHTS.DIRECT_MEMBER, ring: ORBIT_RINGS.RING_1_DIRECT, reason: "Direct member" });
  }

  // Check assigned workstreams or tasks under this project
  const children = allAccessibleProjects.filter((p) => p.parentId === project.id);
  const grandchildren = allAccessibleProjects.filter((p) => children.some((c) => c.id === p.parentId));
  const hasAssignedWork = [...children, ...grandchildren].some(
    (w) => w.ownerId === userId || (Array.isArray(w.memberIds) && w.memberIds.includes(userId))
  );
  if (hasAssignedWork) {
    scores.push({ score: PROXIMITY_WEIGHTS.ASSIGNED_WORK, ring: ORBIT_RINGS.RING_1_DIRECT, reason: "Assigned workstream/task" });
  }

  if (user?.followedProjectIds?.includes(project.id)) {
    scores.push({ score: PROXIMITY_WEIGHTS.FOLLOWED, ring: ORBIT_RINGS.RING_2_FOLLOWED_OR_TEAM, reason: "Followed project" });
  }

  const userTeamIds = new Set<string>(user?.teamIds || []);
  teams.forEach((t) => {
    if (t.memberIds.includes(userId)) userTeamIds.add(t.id);
  });

  if (Array.isArray(project.teamIds) && project.teamIds.some((tid) => userTeamIds.has(tid))) {
    scores.push({ score: PROXIMITY_WEIGHTS.SHARED_TEAM, ring: ORBIT_RINGS.RING_2_FOLLOWED_OR_TEAM, reason: "Shared team" });
  }

  const userProductIds = new Set<string>();
  teams.forEach((t) => {
    if (userTeamIds.has(t.id)) {
      t.productIds.forEach((pid) => userProductIds.add(pid));
    }
  });
  if (Array.isArray(project.productIds) && project.productIds.some((pid) => userProductIds.has(pid))) {
    scores.push({ score: PROXIMITY_WEIGHTS.ASSOCIATED_PRODUCT, ring: ORBIT_RINGS.RING_3_PRODUCT, reason: "Associated product" });
  }

  scores.sort((a, b) => b.score - a.score);
  const best = scores[0];
  return { score: best.score, orbitRing: best.ring, reason: best.reason };
}

export function getAccessibleGraph(userId: string) {
  const user = getUserById(userId);
  const accessible = listAccessibleProjects(userId);
  const teams = listTeams();
  const products = listProducts();

  const byId = new Map(accessible.map((p) => [p.id, p]));
  const findTopLevelProject = (item: PoCProjectItem): PoCProjectItem => {
    let curr = item;
    const seen = new Set<string>();
    while (curr.parentId && byId.has(curr.parentId) && !seen.has(curr.id)) {
      seen.add(curr.id);
      curr = byId.get(curr.parentId)!;
    }
    return curr;
  };

  const scoreCache = new Map<string, { score: number; orbitRing: number; reason: string }>();
  const nodes = accessible.map((item) => {
    const top = findTopLevelProject(item);
    if (!scoreCache.has(top.id)) {
      scoreCache.set(top.id, computeProximityScore(userId, top, accessible, teams, user));
    }
    const prox = scoreCache.get(top.id)!;
    return {
      ...item,
      teamIds: top.teamIds || [],
      productIds: top.productIds || [],
      proximityScore: prox.score,
      orbitRing: prox.orbitRing,
      relationshipReason: prox.reason,
    };
  });

  return { nodes, teams, products };
}
