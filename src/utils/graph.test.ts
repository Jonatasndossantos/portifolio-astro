import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock astro:content package
vi.mock("astro:content", () => {
    return {
        getCollection: async (name: string) => {
            if (name === "topics") {
                return [{ id: "en/docker", data: { title: "Docker", category: "tool" } }];
            }
            if (name === "tags") {
                return [{ id: "en/typescript", data: { title: "TypeScript", category: "language" } }];
            }
            return [];
        }
    };
});

import { getSafeIcon, getIconUrl } from "./icon-helper";

// Mock icon-helper
vi.mock("./icon-helper", () => {
    return {
        getSafeIcon: vi.fn(() => "lucide:cpu"),
        getIconUrl: vi.fn(() => "/icons/cpu.svg")
    };
});

import {
    cleanGraphId,
    addNode,
    addLink,
    mapTaxonomyNodes,
    mapProjectNodes,
    calculateWeights,
    filterFocalGraph,
    ensureDeadLinksExist,
    resolveIconUrl,
    type Node,
    type Link
} from "../pages/graph.json";

describe("graph endpoint utilities", () => {
    describe("cleanGraphId", () => {
        it("should strip locale folder and file extension", () => {
            expect(cleanGraphId("pt/my-article.mdx")).toBe("my-article");
            expect(cleanGraphId("en/sub/topic.md")).toBe("sub/topic");
            expect(cleanGraphId("non-localized-file.md")).toBe("non-localized-file");
        });
    });

    describe("resolveIconUrl", () => {
        beforeEach(() => {
            vi.clearAllMocks();
        });

        it("should call getSafeIcon with default fallbacks and return getIconUrl result", () => {
            const data = {};
            const result = resolveIconUrl(data);

            expect(getSafeIcon).toHaveBeenCalledWith({
                icon: undefined,
                id: "",
                title: "",
                category: "tool"
            });
            expect(getIconUrl).toHaveBeenCalledWith("lucide:cpu");
            expect(result).toBe("/icons/cpu.svg");
        });

        it("should call getSafeIcon with provided values", () => {
            const data = {
                icon: "custom-icon",
                id: "test-id",
                title: "Test Title",
                category: "language"
            };
            const result = resolveIconUrl(data);

            expect(getSafeIcon).toHaveBeenCalledWith({
                icon: "custom-icon",
                id: "test-id",
                title: "Test Title",
                category: "language"
            });
            expect(getIconUrl).toHaveBeenCalledWith("lucide:cpu");
            expect(result).toBe("/icons/cpu.svg");
        });
    });

    describe("addNode & addLink", () => {
        it("should add node if not existing", () => {
            const nodes: Node[] = [];
            addNode(nodes, "node-1", "group-1", "Label 1");
            expect(nodes).toHaveLength(1);
            addNode(nodes, "node-1", "group-1", "Label 1");
            expect(nodes).toHaveLength(1);
        });

        it("should add link if not existing", () => {
            const links: Link[] = [];
            addLink(links, "src", "tgt");
            expect(links).toHaveLength(1);
            addLink(links, "src", "tgt");
            expect(links).toHaveLength(1);
        });
    });

    describe("mapTaxonomyNodes", () => {
        it("should transform collection items into graph nodes", () => {
            const nodes: Node[] = [];
            const mockTopics = [
                { id: "en/docker", data: { title: "Docker", category: "tool" } }
            ];
            mapTaxonomyNodes(nodes, mockTopics, []);
            expect(nodes).toHaveLength(1);
            expect(nodes[0]).toEqual({
                id: "topics/docker",
                group: "topics",
                label: "Docker",
                icon: "/icons/cpu.svg",
                hasRoute: true
            });
        });
    });

    describe("mapProjectNodes", () => {
        it("should transform project items into graph nodes and links", () => {
            const nodes: Node[] = [];
            const links: Link[] = [];
            const mockProjects = [
                {
                    id: "en/my-project",
                    data: {
                        title: "My Project",
                        relatedTopics: ["docker", { id: "kubernetes" }],
                        tags: ["typescript"],
                        relatedServices: [{ id: "consulting" }],
                        relatedPosts: ["my-post"]
                    }
                }
            ];

            mapProjectNodes(nodes, links, mockProjects);

            expect(nodes).toHaveLength(1);
            expect(nodes[0]).toEqual({
                id: "projects/my-project",
                group: "projects",
                label: "My Project",
                icon: "/icons/cpu.svg", // From mock icon-helper
                hasRoute: true
            });

            expect(links).toHaveLength(5);
            expect(links).toContainEqual({ source: "projects/my-project", target: "topics/docker" });
            expect(links).toContainEqual({ source: "projects/my-project", target: "topics/kubernetes" });
            expect(links).toContainEqual({ source: "projects/my-project", target: "tags/typescript" });
            expect(links).toContainEqual({ source: "projects/my-project", target: "services/consulting" });
            expect(links).toContainEqual({ source: "projects/my-project", target: "blog/my-post" });
        });

        it("should handle projects with no relations gracefully", () => {
            const nodes: Node[] = [];
            const links: Link[] = [];
            const mockProjects = [
                {
                    id: "en/simple-project",
                    data: {
                        title: "Simple Project"
                    }
                }
            ];

            mapProjectNodes(nodes, links, mockProjects);

            expect(nodes).toHaveLength(1);
            expect(nodes[0].id).toBe("projects/simple-project");
            expect(links).toHaveLength(0);
        });
    });

    describe("calculateWeights", () => {
        it("should sum degrees of nodes", () => {
            const nodes: Node[] = [
                { id: "n1", group: "g", label: "N1", hasRoute: true },
                { id: "n2", group: "g", label: "N2", hasRoute: true }
            ];
            const links: Link[] = [{ source: "n1", target: "n2" }];
            calculateWeights(nodes, links);
            expect(nodes[0].weight).toBe(1);
            expect(nodes[1].weight).toBe(1);
        });
    });

    describe("filterFocalGraph", () => {
        it("should isolate nodes linked to the focal node", () => {
            const nodes: Node[] = [
                { id: "focal", group: "g", label: "F", hasRoute: true },
                { id: "connected", group: "g", label: "C", hasRoute: true },
                { id: "isolated", group: "g", label: "I", hasRoute: true }
            ];
            const links: Link[] = [
                { source: "focal", target: "connected" }
            ];
            const result = filterFocalGraph(nodes, links, "focal");
            expect(result.nodes).toHaveLength(2);
            expect(result.links).toHaveLength(1);
            expect(result.nodes.map(n => n.id)).toContain("focal");
            expect(result.nodes.map(n => n.id)).toContain("connected");
            expect(result.nodes.map(n => n.id)).not.toContain("isolated");
        });
    });

    describe("ensureDeadLinksExist", () => {
        it("should do nothing if all targets exist", () => {
            const nodes: Node[] = [
                { id: "node1", group: "g", label: "Node 1", hasRoute: true },
                { id: "node2", group: "g", label: "Node 2", hasRoute: true }
            ];
            const links: Link[] = [
                { source: "node1", target: "node2" }
            ];

            ensureDeadLinksExist(nodes, links);

            expect(nodes).toHaveLength(2);
        });

        it("should create a fallback node if target is missing (without slashes)", () => {
            const nodes: Node[] = [
                { id: "node1", group: "g", label: "Node 1", hasRoute: true }
            ];
            const links: Link[] = [
                { source: "node1", target: "missing-node" }
            ];

            ensureDeadLinksExist(nodes, links);

            expect(nodes).toHaveLength(2);
            expect(nodes[1]).toEqual({
                id: "missing-node",
                group: "unknown",
                label: "missing-node",
                icon: undefined,
                hasRoute: false
            });
        });

        it("should create a fallback node and extract label if target is missing (with slashes)", () => {
            const nodes: Node[] = [
                { id: "node1", group: "g", label: "Node 1", hasRoute: true }
            ];
            const links: Link[] = [
                { source: "node1", target: "projects/missing-project" }
            ];

            ensureDeadLinksExist(nodes, links);

            expect(nodes).toHaveLength(2);
            expect(nodes[1]).toEqual({
                id: "projects/missing-project",
                group: "unknown",
                label: "missing-project",
                icon: undefined,
                hasRoute: false
            });
        });
    });
});
