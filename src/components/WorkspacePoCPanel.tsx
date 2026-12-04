import React, { useEffect, useMemo, useState } from "react";
import { Lock, Globe, Plus, Search, Tag, User, Send, X } from "lucide-react";

export interface PoCUser {
  id: string;
  name: string;
  role: string;
  avatarUrl: string;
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
  proximityScore?: number;
  orbitRing?: number;
  relationshipReason?: string;
  tags: string[];
  updatedAt: string;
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

interface WorkspacePoCPanelProps {
  onSelectProjectItem?: (item: PoCProjectItem) => void;
}

export const WorkspacePoCPanel: React.FC<WorkspacePoCPanelProps> = ({
  onSelectProjectItem,
}) => {
  const [users, setUsers] = useState<PoCUser[]>([]);
  const [activeUserId, setActiveUserId] = useState<string>("chris");
  const [projects, setProjects] = useState<PoCProjectItem[]>([]);
  const [updates, setUpdates] = useState<PoCUpdate[]>([]);
  const [teams, setTeams] = useState<PoCTeam[]>([]);
  const [products, setProducts] = useState<PoCProduct[]>([]);
  const [exploreMode, setExploreMode] = useState<"universe" | "products" | "organization">("universe");
  const [inspectedProject, setInspectedProject] = useState<PoCProjectItem | null>(null);

  // Search & Filter state
  const [query, setQuery] = useState("");
  const [selectedTag, setSelectedTag] = useState("");
  const [selectedAuthor, setSelectedAuthor] = useState("");

  // Daily Update composer state
  const [updateTargetId, setUpdateTargetId] = useState("");
  const [updateMode, setUpdateMode] = useState<"freeform" | "structured">("freeform");
  const [updateContent, setUpdateContent] = useState("");
  const [accomplished, setAccomplished] = useState("");
  const [blockers, setBlockers] = useState("");
  const [nextSteps, setNextSteps] = useState("");
  const [updateTagInput, setUpdateTagInput] = useState("");
  const [updateTags, setUpdateTags] = useState<string[]>([]);
  const [showTagSuggestions, setShowTagSuggestions] = useState(false);

  // New Project/Workstream/Task form state
  const [showNewForm, setShowNewForm] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newSummary, setNewSummary] = useState("");
  const [newKind, setNewKind] = useState<"Top-level Project" | "Workstream" | "Task">("Top-level Project");
  const [newParentId, setNewParentId] = useState<string>("");
  const [newVisibility, setNewVisibility] = useState<"public" | "private">("public");
  const [newAllowedUsers, setNewAllowedUsers] = useState<string[]>([]);
  const [newTagsInput, setNewTagsInput] = useState("");

  const headers = useMemo(
    () => ({
      "Content-Type": "application/json",
      "x-user-id": activeUserId,
    }),
    [activeUserId]
  );

  const loadUsers = async () => {
    const res = await fetch("/api/users");
    if (res.ok) {
      const data = await res.json();
      setUsers(data.users || []);
    }
  };

  const loadWorkspace = async () => {
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    if (selectedTag) params.set("tag", selectedTag);
    if (selectedAuthor) params.set("userId", selectedAuthor);

    const [searchRes, graphRes] = await Promise.all([
      fetch(`/api/search?${params.toString()}`, { headers }),
      fetch(`/api/graph`, { headers }),
    ]);
    if (graphRes.ok) {
      const gData = await graphRes.json();
      setTeams(gData.teams || []);
      setProducts(gData.products || []);
      const graphNodesMap = new Map<string, any>((gData.nodes || []).map((n: any) => [n.id, n]));
      if (searchRes.ok) {
        const data = await searchRes.json();
        const merged = (data.projects || []).map((p: PoCProjectItem) => ({
          ...p,
          ...(graphNodesMap.get(p.id) || {}),
        }));
        setProjects(merged);
        setUpdates(data.updates || []);
      }
    } else if (searchRes.ok) {
      const data = await searchRes.json();
      setProjects(data.projects || []);
      setUpdates(data.updates || []);
    }
  };

  const handleToggleFollow = async (projectId: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const res = await fetch(`/api/users/${activeUserId}/follow`, {
      method: "POST",
      headers,
      body: JSON.stringify({ projectId }),
    });
    if (res.ok) {
      await loadUsers();
      await loadWorkspace();
    }
  };

  useEffect(() => {
    loadUsers();
  }, []);

  useEffect(() => {
    loadWorkspace();
  }, [activeUserId, query, selectedTag, selectedAuthor]);

  const allTags = useMemo(() => {
    const set = new Set<string>();
    projects.forEach((p) => p.tags.forEach((t) => set.add(t)));
    updates.forEach((u) => u.tags.forEach((t) => set.add(t)));
    return Array.from(set).sort();
  }, [projects, updates]);

  const userMap = useMemo(() => {
    return new Map(users.map((u) => [u.id, u]));
  }, [users]);

  const projectMap = useMemo(() => {
    return new Map(projects.map((p) => [p.id, p]));
  }, [projects]);

  const handleAddUpdateTag = (raw: string) => {
    const clean = raw.trim().toLowerCase().replace(/^#/, "");
    if (clean && !updateTags.includes(clean)) {
      setUpdateTags([...updateTags, clean]);
    }
    setUpdateTagInput("");
    setShowTagSuggestions(false);
  };

  const detectedHashtags = useMemo(() => {
    const text =
      updateMode === "freeform"
        ? updateContent
        : `${accomplished} ${blockers} ${nextSteps}`;
    const matches = Array.from(text.matchAll(/#([a-zA-Z0-9_-]+)/g)).map((m) =>
      m[1].toLowerCase()
    );
    return Array.from(new Set(matches)).filter((t) => !updateTags.includes(t));
  }, [updateMode, updateContent, accomplished, blockers, nextSteps, updateTags]);

  const tagSuggestions = useMemo(() => {
    const q = updateTagInput.trim().toLowerCase().replace(/^#/, "");
    return allTags
      .filter((t) => !updateTags.includes(t) && (!q || t.includes(q)))
      .slice(0, 6);
  }, [allTags, updateTags, updateTagInput]);

  const handleSubmitUpdate = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const hasStructured =
      updateMode === "structured" &&
      (accomplished.trim() || blockers.trim() || nextSteps.trim());
    if (updateMode === "freeform" && !updateContent.trim()) return;
    if (updateMode === "structured" && !hasStructured) return;

    const target = projectMap.get(updateTargetId);
    const projectId =
      target?.parentId && projectMap.get(target.parentId)?.kind === "Top-level Project"
        ? target.parentId
        : target?.id || projects[0]?.id || "";

    const res = await fetch("/api/updates", {
      method: "POST",
      headers,
      body: JSON.stringify({
        projectId,
        targetId: updateTargetId || projectId,
        content: updateMode === "freeform" ? updateContent.trim() : "",
        mode: updateMode,
        structured:
          updateMode === "structured"
            ? {
                accomplished: accomplished.trim() || undefined,
                blockers: blockers.trim() || undefined,
                next: nextSteps.trim() || undefined,
              }
            : undefined,
        tags: updateTags,
      }),
    });
    if (res.ok) {
      setUpdateContent("");
      setAccomplished("");
      setBlockers("");
      setNextSteps("");
      setUpdateTags([]);
      await loadWorkspace();
    }
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const tags = newTagsInput
      .split(",")
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);

    const res = await fetch("/api/projects", {
      method: "POST",
      headers,
      body: JSON.stringify({
        title: newTitle.trim(),
        summary: newSummary.trim(),
        kind: newKind,
        parentId: newKind === "Top-level Project" ? null : newParentId || null,
        visibility: newVisibility,
        allowedUserIds: newVisibility === "private" ? Array.from(new Set([...newAllowedUsers, activeUserId])) : [],
        tags,
      }),
    });
    if (res.ok) {
      setNewTitle("");
      setNewSummary("");
      setNewTagsInput("");
      setNewAllowedUsers([]);
      setShowNewForm(false);
      await loadWorkspace();
    }
  };

  return (
    <div className="flex flex-col h-full bg-zinc-950 text-zinc-100 border-l border-zinc-800 overflow-hidden">
      {/* Header & User Switcher */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-800 bg-zinc-900/60">
        <div>
          <h2 className="text-sm font-semibold tracking-tight text-white">
            Workspace & Daily Updates
          </h2>
          <p className="text-xs text-zinc-400">
            JSON-backed PoC • Private projects filtered by active user
          </p>
        </div>

        <div className="flex items-center gap-2">
          <User className="w-4 h-4 text-zinc-400" />
          <select
            aria-label="Switch active user"
            value={activeUserId}
            onChange={(e) => {
              setActiveUserId(e.target.value);
              setInspectedProject(null);
            }}
            className="bg-zinc-900 border border-zinc-700 rounded-md px-2.5 py-1.5 text-xs text-zinc-100 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          >
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} ({u.role})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="p-3 border-b border-zinc-800 space-y-2 bg-zinc-900/30">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-zinc-400 absolute left-2.5 top-2.5" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search projects, tasks, updates, #tags..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-zinc-900 border border-zinc-700 rounded-md text-zinc-100 placeholder-zinc-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>
          <select
            aria-label="Filter by author"
            value={selectedAuthor}
            onChange={(e) => setSelectedAuthor(e.target.value)}
            className="bg-zinc-900 border border-zinc-700 rounded-md px-2 py-1.5 text-xs text-zinc-200"
          >
            <option value="">All users</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setShowNewForm(!showNewForm)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md bg-indigo-600 hover:bg-indigo-500 text-white"
          >
            <Plus className="w-3.5 h-3.5" />
            New Item
          </button>
        </div>

        {/* Tag Filter Pills & Explore Modes */}
        <div className="flex items-center gap-1.5 pt-1">
          {(["universe", "products", "organization"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setExploreMode(m)}
              className={`px-2 py-1 rounded text-[11px] font-medium transition ${
                exploreMode === m
                  ? "bg-indigo-600 text-white"
                  : "bg-zinc-900 text-zinc-400 hover:text-zinc-200 border border-zinc-800"
              }`}
            >
              {m === "universe" ? "My Universe" : m === "products" ? "Explore Products" : "Explore Org"}
            </button>
          ))}
        </div>

        {allTags.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <Tag className="w-3 h-3 text-zinc-500" />
            <button
              type="button"
              onClick={() => setSelectedTag("")}
              className={`px-2 py-0.5 rounded-full text-[11px] ${
                selectedTag === ""
                  ? "bg-indigo-600 text-white"
                  : "bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
              }`}
            >
              All
            </button>
            {allTags.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setSelectedTag(selectedTag === t ? "" : t)}
                className={`px-2 py-0.5 rounded-full text-[11px] ${
                  selectedTag === t
                    ? "bg-indigo-600 text-white"
                    : "bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
                }`}
              >
                #{t}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* New Project / Workstream / Task Form */}
      {showNewForm && (
        <form
          onSubmit={handleCreateProject}
          className="p-3 border-b border-zinc-800 bg-zinc-900/80 space-y-2.5"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-zinc-200">
              Create Project / Workstream / Task
            </span>
            <button
              type="button"
              onClick={() => setShowNewForm(false)}
              className="text-zinc-400 hover:text-zinc-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              required
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Title"
              className="px-2.5 py-1.5 text-xs bg-zinc-950 border border-zinc-700 rounded-md text-zinc-100"
            />
            <select
              value={newKind}
              onChange={(e) => setNewKind(e.target.value as any)}
              className="px-2.5 py-1.5 text-xs bg-zinc-950 border border-zinc-700 rounded-md text-zinc-100"
            >
              <option value="Top-level Project">Top-level Project</option>
              <option value="Workstream">Workstream</option>
              <option value="Task">Task</option>
            </select>
          </div>
          {newKind !== "Top-level Project" && (
            <select
              value={newParentId}
              onChange={(e) => setNewParentId(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs bg-zinc-950 border border-zinc-700 rounded-md text-zinc-100"
            >
              <option value="">Select containing project/workstream...</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  [{p.kind}] {p.title}
                </option>
              ))}
            </select>
          )}
          <input
            type="text"
            value={newSummary}
            onChange={(e) => setNewSummary(e.target.value)}
            placeholder="Short summary..."
            className="w-full px-2.5 py-1.5 text-xs bg-zinc-950 border border-zinc-700 rounded-md text-zinc-100"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={newTagsInput}
              onChange={(e) => setNewTagsInput(e.target.value)}
              placeholder="Tags (comma-separated)"
              className="px-2.5 py-1.5 text-xs bg-zinc-950 border border-zinc-700 rounded-md text-zinc-100"
            />
            <select
              value={newVisibility}
              onChange={(e) => setNewVisibility(e.target.value as "public" | "private")}
              className="px-2.5 py-1.5 text-xs bg-zinc-950 border border-zinc-700 rounded-md text-zinc-100"
            >
              <option value="public">Public (All users)</option>
              <option value="private">Private (Selected users)</option>
            </select>
          </div>
          {newVisibility === "private" && (
            <div className="flex flex-wrap gap-2 text-xs text-zinc-300">
              <span className="text-zinc-400">Allow access:</span>
              {users.map((u) => (
                <label key={u.id} className="inline-flex items-center gap-1">
                  <input
                    type="checkbox"
                    checked={u.id === activeUserId || newAllowedUsers.includes(u.id)}
                    disabled={u.id === activeUserId}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setNewAllowedUsers([...newAllowedUsers, u.id]);
                      } else {
                        setNewAllowedUsers(newAllowedUsers.filter((id) => id !== u.id));
                      }
                    }}
                  />
                  {u.name}
                </label>
              ))}
            </div>
          )}
          <button
            type="submit"
            className="w-full py-1.5 text-xs font-medium rounded-md bg-emerald-600 hover:bg-emerald-500 text-white"
          >
            Save Item
          </button>
        </form>
      )}

      {/* Main Scrollable Content: Projects + Daily Updates */}
      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        {/* Project Inspector */}
        {inspectedProject && (
          <div className="p-3 rounded-lg bg-zinc-900 border border-indigo-500/40 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5">
                  {inspectedProject.visibility === "private" ? (
                    <Lock className="w-3.5 h-3.5 text-amber-400" />
                  ) : (
                    <Globe className="w-3.5 h-3.5 text-emerald-400" />
                  )}
                  <h4 className="text-xs font-semibold text-white">{inspectedProject.title}</h4>
                </div>
                <p className="text-[11px] text-zinc-400 mt-0.5">{inspectedProject.summary}</p>
              </div>
              <button
                type="button"
                onClick={() => setInspectedProject(null)}
                className="text-zinc-400 hover:text-zinc-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 text-[11px] text-zinc-300">
              <div>
                <span className="text-zinc-500">Owner: </span>
                {userMap.get(inspectedProject.ownerId)?.name || inspectedProject.ownerId}
              </div>
              <div>
                <span className="text-zinc-500">Proximity: </span>
                {inspectedProject.relationshipReason || "Public"} (Ring {inspectedProject.orbitRing || 4})
              </div>
              <div>
                <span className="text-zinc-500">Teams: </span>
                {(inspectedProject.teamIds || [])
                  .map((tid) => teams.find((t) => t.id === tid)?.name || tid)
                  .join(", ") || "None"}
              </div>
              <div>
                <span className="text-zinc-500">Products: </span>
                {(inspectedProject.productIds || [])
                  .map((pid) => products.find((pr) => pr.id === pid)?.name || pid)
                  .join(", ") || "None"}
              </div>
            </div>
          </div>
        )}

        {/* Accessible Projects */}
        <section className="space-y-2">
          {(() => {
            const filteredProjects = projects.filter((p) => {
              if (exploreMode === "universe") return true;
              if (exploreMode === "products") {
                return (p.productIds && p.productIds.length > 0) || p.kind !== "Top-level Project";
              }
              return p.visibility === "public";
            });
            return (
              <>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Projects & Tasks ({filteredProjects.length})
                </h3>
                <div className="space-y-1.5">
                  {filteredProjects.map((p) => {
                const activeUser = userMap.get(activeUserId);
                const isFollowed = (activeUser as any)?.followedProjectIds?.includes(p.id);
                return (
              <div
                key={p.id}
                onClick={() => {
                  setInspectedProject(p);
                  onSelectProjectItem?.(p);
                }}
                className="p-2.5 rounded-lg bg-zinc-900/70 border border-zinc-800 hover:border-zinc-700 cursor-pointer transition"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {p.visibility === "private" ? (
                      <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    ) : (
                      <Globe className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    )}
                    <span className="text-xs font-medium text-zinc-100 truncate">
                      {p.title}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {p.orbitRing && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-950/70 text-indigo-300 border border-indigo-800/50">
                        Ring {p.orbitRing}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={(e) => handleToggleFollow(p.id, e)}
                      className={`text-[10px] px-1.5 py-0.5 rounded border transition ${
                        isFollowed
                          ? "bg-amber-500/20 text-amber-300 border-amber-500/40"
                          : "bg-zinc-800 text-zinc-300 border-zinc-700 hover:bg-zinc-700"
                      }`}
                    >
                      {isFollowed ? "Following" : "Follow"}
                    </button>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400">
                      {p.kind}
                    </span>
                  </div>
                </div>
                {p.summary && (
                  <p className="text-xs text-zinc-400 mt-1 line-clamp-2">{p.summary}</p>
                )}
                {p.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    {p.tags.map((t) => (
                      <span
                        key={t}
                        className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-950/60 text-indigo-300 border border-indigo-800/40"
                      >
                        #{t}
                      </span>
                    ))}
                  </div>
                )}
              </div>
                );
              })}
                </div>
              </>
            );
          })()}
        </section>

        {/* Daily Updates Feed */}
        <section className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Daily Updates ({updates.length})
          </h3>
          <div className="space-y-2">
            {updates.map((u) => {
              const author = userMap.get(u.authorId);
              const target = projectMap.get(u.targetId) || projectMap.get(u.projectId);
              return (
                <div
                  key={u.id}
                  className="p-2.5 rounded-lg bg-zinc-900/50 border border-zinc-800/80 space-y-1"
                >
                  <div className="flex items-center justify-between text-[11px] text-zinc-400">
                    <span className="font-medium text-zinc-200">
                      {author?.name || u.authorId}
                    </span>
                    <span>{new Date(u.createdAt).toLocaleDateString()}</span>
                  </div>
                  {target && (
                    <div className="text-[11px] text-indigo-400">
                      {target.title}
                    </div>
                  )}
                  {u.mode === "structured" && u.structured ? (
                    <div className="space-y-1 text-xs text-zinc-200 pt-0.5">
                      {u.structured.accomplished && (
                        <div>
                          <span className="text-[10px] font-semibold uppercase tracking-wide text-emerald-400 mr-1.5">
                            Accomplished:
                          </span>
                          {u.structured.accomplished}
                        </div>
                      )}
                      {u.structured.blockers && (
                        <div>
                          <span className="text-[10px] font-semibold uppercase tracking-wide text-amber-400 mr-1.5">
                            Blockers:
                          </span>
                          {u.structured.blockers}
                        </div>
                      )}
                      {u.structured.next && (
                        <div>
                          <span className="text-[10px] font-semibold uppercase tracking-wide text-indigo-400 mr-1.5">
                            Next:
                          </span>
                          {u.structured.next}
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-zinc-200">{u.content}</p>
                  )}
                  {u.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-1">
                      {u.tags.map((t) => (
                        <span
                          key={t}
                          className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300"
                        >
                          #{t}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Log Daily Update Composer */}
      <form
        onSubmit={handleSubmitUpdate}
        className="p-3 border-t border-zinc-800 bg-zinc-900/80 space-y-2"
      >
        <div className="flex items-center gap-2">
          <select
            aria-label="Select project or task for update"
            value={updateTargetId}
            onChange={(e) => setUpdateTargetId(e.target.value)}
            className="flex-1 px-2 py-1.5 text-xs bg-zinc-950 border border-zinc-700 rounded-md text-zinc-200"
          >
            <option value="">Select project or task...</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.visibility === "private" ? "🔒 " : ""}
                {p.title}
              </option>
            ))}
          </select>

          <div className="inline-flex rounded-md bg-zinc-950 border border-zinc-700 p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setUpdateMode("freeform")}
              className={`px-2 py-1 rounded ${
                updateMode === "freeform"
                  ? "bg-indigo-600 text-white font-medium"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              Freeform
            </button>
            <button
              type="button"
              onClick={() => setUpdateMode("structured")}
              className={`px-2 py-1 rounded ${
                updateMode === "structured"
                  ? "bg-indigo-600 text-white font-medium"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              Structured
            </button>
          </div>
        </div>

        {updateMode === "freeform" ? (
          <textarea
            rows={2}
            value={updateContent}
            onChange={(e) => setUpdateContent(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                e.preventDefault();
                handleSubmitUpdate();
              }
            }}
            placeholder="Log a daily update or accomplishment (use #tags inline, Cmd/Ctrl+Enter to send)..."
            className="w-full px-2.5 py-1.5 text-xs bg-zinc-950 border border-zinc-700 rounded-md text-zinc-100 placeholder-zinc-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          />
        ) : (
          <div className="space-y-1.5">
            <input
              type="text"
              value={accomplished}
              onChange={(e) => setAccomplished(e.target.value)}
              placeholder="Accomplished: What did you finish today? (#tags supported)"
              className="w-full px-2.5 py-1.5 text-xs bg-zinc-950 border border-zinc-700 rounded-md text-zinc-100 placeholder-zinc-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
            />
            <input
              type="text"
              value={blockers}
              onChange={(e) => setBlockers(e.target.value)}
              placeholder="Blockers: Anything slowing you down?"
              className="w-full px-2.5 py-1.5 text-xs bg-zinc-950 border border-zinc-700 rounded-md text-zinc-100 placeholder-zinc-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
            />
            <input
              type="text"
              value={nextSteps}
              onChange={(e) => setNextSteps(e.target.value)}
              placeholder="Next: What's up next?"
              className="w-full px-2.5 py-1.5 text-xs bg-zinc-950 border border-zinc-700 rounded-md text-zinc-100 placeholder-zinc-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>
        )}

        <div className="relative flex items-center gap-2">
          <div className="relative flex-1">
            <input
              type="text"
              value={updateTagInput}
              onFocus={() => setShowTagSuggestions(true)}
              onBlur={() => setTimeout(() => setShowTagSuggestions(false), 150)}
              onChange={(e) => {
                setUpdateTagInput(e.target.value);
                setShowTagSuggestions(true);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === ",") {
                  e.preventDefault();
                  handleAddUpdateTag(updateTagInput);
                }
              }}
              placeholder="Add tag + Enter"
              className="w-full px-2.5 py-1 text-xs bg-zinc-950 border border-zinc-700 rounded-md text-zinc-100"
            />
            {showTagSuggestions && tagSuggestions.length > 0 && (
              <div className="absolute bottom-full left-0 right-0 mb-1 rounded-md bg-zinc-900 border border-zinc-700 shadow-lg z-20 max-h-32 overflow-y-auto">
                {tagSuggestions.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleAddUpdateTag(t);
                    }}
                    className="w-full text-left px-2.5 py-1 text-xs text-zinc-200 hover:bg-indigo-600/30"
                  >
                    #{t}
                  </button>
                ))}
              </div>
            )}
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-md bg-indigo-600 hover:bg-indigo-500 text-white"
          >
            <Send className="w-3.5 h-3.5" />
            Log Update
          </button>
        </div>

        {(updateTags.length > 0 || detectedHashtags.length > 0) && (
          <div className="flex flex-wrap items-center gap-1">
            {updateTags.map((t) => (
              <span
                key={t}
                className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-indigo-950 text-indigo-300 border border-indigo-800"
              >
                #{t}
                <button
                  type="button"
                  onClick={() => setUpdateTags(updateTags.filter((x) => x !== t))}
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
            {detectedHashtags.map((t) => (
              <span
                key={`auto-${t}`}
                title="Detected from text"
                className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-zinc-800/80 text-zinc-300 border border-dashed border-zinc-600"
              >
                #{t}
              </span>
            ))}
          </div>
        )}
      </form>
    </div>
  );
};
