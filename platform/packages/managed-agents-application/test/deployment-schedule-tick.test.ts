/**
 * Tests for scheduled deployment tick (plan cma-wave-1, 3.4).
 *
 * These tests verify that:
 * 1. tickScheduledDeployments scans active deployments with schedules
 * 2. Runs are created with triggerContext.kind: "schedule"
 * 3. Deployments without schedules are skipped
 * 4. Paused/deployments are not triggered
 */

import { describe, it, expect, beforeEach, vi } from "vitest";
import { DeploymentsApplicationService } from "../src/deployments/application";
import type { DeploymentsApplicationServiceDependencies } from "../src/deployments/application";
import type { StoredDeployment } from "@open-managed-agents/deployment-store";
import type { DeploymentRun } from "@open-managed-agents/domain/deployments";

describe("Deployment schedule tick", () => {
  let deps: DeploymentsApplicationServiceDependencies;
  let clock: { nowValue: Date };

  beforeEach(() => {
    clock = { nowValue: new Date("2026-01-01T00:00:00.000Z") };

    const mockClock = {
      now: () => clock.nowValue,
    };

    const mockAgents = {
      find: vi.fn(),
    };

    const mockEnvironments = {
      find: vi.fn(),
    };

    const mockFiles = {
      retrieve: vi.fn(),
    };

    const mockMemoryStores = {
      find: vi.fn(),
    };

    const mockVaults = {
      find: vi.fn(),
    };

    const mockSchedules = {
      plan: vi.fn().mockResolvedValue({
        type: "planned",
        schedule: {
          expression: "0 * * * *",
          timezone: "Asia/Almaty",
          lastRunAt: null,
          upcomingRunsAt: ["2026-01-01T00:00:00.000Z"],
        },
      }),
    };

    const mockSessions = {
      launch: vi.fn().mockResolvedValue({
        type: "launched",
        sessionId: "sess_scheduled_001",
      }),
    };

    const mockIds = {
      nextDeploymentId: () => "deploy_001",
      nextDeploymentRunId: () => "run_schedule_001",
    };

    const mockStore: Partial<typeof import("@open-managed-agents/deployment-store").DeploymentStore> = {
      find: vi.fn(),
      list: vi.fn(),
      insert: vi.fn(),
      replace: vi.fn(),
    };

    const mockRuns: Partial<typeof import("@open-managed-agents/deployment-run-store").DeploymentRunStore> = {
      beginManual: vi.fn(),
      beginScheduled: vi.fn().mockResolvedValue({
        type: "began",
        record: {
          run: {
            id: "run_schedule_001",
            agent: { id: "agent_001", version: 1 },
            createdAt: "2026-01-01T00:00:00.000Z",
            deploymentId: "deploy_001",
            error: null,
            sessionId: null,
            triggerContext: { kind: "schedule", scheduledAt: "2026-01-01T00:00:00.000Z" },
          },
          revision: 1,
        },
      }),
      finalize: vi.fn().mockResolvedValue({
        type: "finalized",
        record: {
          run: {
            id: "run_schedule_001",
            agent: { id: "agent_001", version: 1 },
            createdAt: "2026-01-01T00:00:00.000Z",
            deploymentId: "deploy_001",
            error: null,
            sessionId: "sess_scheduled_001",
            triggerContext: { kind: "schedule", scheduledAt: "2026-01-01T00:00:00.000Z" },
          },
          revision: 2,
        },
      }),
      find: vi.fn(),
      list: vi.fn(),
    };

    deps = {
      workspaceId: "ws_default",
      agents: mockAgents as any,
      environments: mockEnvironments as any,
      files: mockFiles as any,
      memoryStores: mockMemoryStores as any,
      store: mockStore as any,
      runs: mockRuns as any,
      schedules: mockSchedules as any,
      sessions: mockSessions as any,
      vaults: mockVaults as any,
      clock: mockClock,
      ids: mockIds,
    } as DeploymentsApplicationServiceDependencies;
  });

  it("fires runs for deployments with active schedules", async () => {
    const service = new DeploymentsApplicationService(deps);

    (deps.store.list as any).mockResolvedValue([
      {
        deployment: {
          id: "deploy_001",
          name: "Nightly report",
          agent: { id: "agent_001", version: 1 },
          environmentId: "env_001",
          status: "active",
          archivedAt: null,
          pausedReason: null,
          schedule: {
            expression: "0 * * * *",
            timezone: "Asia/Almaty",
            lastRunAt: null,
            upcomingRunsAt: ["2026-01-01T01:00:00.000Z"],
          },
          resources: [],
          vaultIds: [],
          metadata: {},
          initialEvents: [],
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
        revision: 1,
        resourceSecrets: [],
      } as StoredDeployment,
    ]);

    const fired = await service.tickScheduledDeployments();

    expect(fired).toHaveLength(1);
    expect(fired[0]).toBe("run_schedule_001");
    expect(deps.runs.beginScheduled).toHaveBeenCalledWith(
      expect.objectContaining({
        deploymentId: "deploy_001",
      }),
    );
  });

  it("skips deployments without schedules", async () => {
    const service = new DeploymentsApplicationService(deps);

    (deps.store.list as any).mockResolvedValue([
      {
        deployment: {
          id: "deploy_002",
          name: "No schedule",
          agent: { id: "agent_002", version: 1 },
          environmentId: "env_002",
          status: "active",
          archivedAt: null,
          pausedReason: null,
          schedule: null,
          resources: [],
          vaultIds: [],
          metadata: {},
          initialEvents: [],
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
        revision: 1,
        resourceSecrets: [],
      } as StoredDeployment,
    ]);

    const fired = await service.tickScheduledDeployments();

    expect(fired).toHaveLength(0);
    expect(deps.runs.beginScheduled).not.toHaveBeenCalled();
  });

  it("skips paused deployments", async () => {
    const service = new DeploymentsApplicationService(deps);

    (deps.store.list as any).mockResolvedValue([
      {
        deployment: {
          id: "deploy_003",
          name: "Paused deployment",
          agent: { id: "agent_003", version: 1 },
          environmentId: "env_003",
          status: "paused",
          archivedAt: null,
          pausedReason: { kind: "manual" },
          schedule: {
            expression: "0 * * * *",
            timezone: "Asia/Almaty",
            lastRunAt: null,
            upcomingRunsAt: [],
          },
          resources: [],
          vaultIds: [],
          metadata: {},
          initialEvents: [],
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
        revision: 1,
        resourceSecrets: [],
      } as StoredDeployment,
    ]);

    const fired = await service.tickScheduledDeployments();

    expect(fired).toHaveLength(0);
  });

  it("skips deployments whose last run was within the last minute", async () => {
    const service = new DeploymentsApplicationService(deps);

    // Last run was 30 seconds ago
    clock.nowValue = new Date("2026-01-01T00:00:30.000Z");

    (deps.store.list as any).mockResolvedValue([
      {
        deployment: {
          id: "deploy_004",
          name: "Recently run",
          agent: { id: "agent_004", version: 1 },
          environmentId: "env_004",
          status: "active",
          archivedAt: null,
          pausedReason: null,
          schedule: {
            expression: "0 * * * *",
            timezone: "Asia/Almaty",
            lastRunAt: "2026-01-01T00:00:00.000Z",
            upcomingRunsAt: [],
          },
          resources: [],
          vaultIds: [],
          metadata: {},
          initialEvents: [],
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
        revision: 1,
        resourceSecrets: [],
      } as StoredDeployment,
    ]);

    const fired = await service.tickScheduledDeployments();

    expect(fired).toHaveLength(0);
  });

  it("allows runs when last run was more than a minute ago", async () => {
    const service = new DeploymentsApplicationService(deps);

    // Last run was 2 minutes ago
    clock.nowValue = new Date("2026-01-01T00:02:00.000Z");

    (deps.store.list as any).mockResolvedValue([
      {
        deployment: {
          id: "deploy_005",
          name: "Old run",
          agent: { id: "agent_005", version: 1 },
          environmentId: "env_005",
          status: "active",
          archivedAt: null,
          pausedReason: null,
          schedule: {
            expression: "0 * * * *",
            timezone: "Asia/Almaty",
            lastRunAt: "2026-01-01T00:00:00.000Z",
            upcomingRunsAt: [],
          },
          resources: [],
          vaultIds: [],
          metadata: {},
          initialEvents: [],
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
        revision: 1,
        resourceSecrets: [],
      } as StoredDeployment,
    ]);

    const fired = await service.tickScheduledDeployments();

    expect(fired).toHaveLength(1);
    expect(fired[0]).toBe("run_schedule_001");
  });

  it("returns empty array when no deployments exist", async () => {
    const service = new DeploymentsApplicationService(deps);

    (deps.store.list as any).mockResolvedValue([]);

    const fired = await service.tickScheduledDeployments();

    expect(fired).toEqual([]);
  });

  it("creates runs with schedule trigger context", async () => {
    const service = new DeploymentsApplicationService(deps);

    (deps.store.list as any).mockResolvedValue([
      {
        deployment: {
          id: "deploy_006",
          name: "Schedule test",
          agent: { id: "agent_006", version: 1 },
          environmentId: "env_006",
          status: "active",
          archivedAt: null,
          pausedReason: null,
          schedule: {
            expression: "30 * * * *",
            timezone: "Asia/Almaty",
            lastRunAt: null,
            upcomingRunsAt: [],
          },
          resources: [],
          vaultIds: [],
          metadata: {},
          initialEvents: [],
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
        revision: 1,
        resourceSecrets: [],
      } as StoredDeployment,
    ]);

    // Reset the mock to capture the call
    const beginScheduledSpy = vi.spyOn(deps.runs, "beginScheduled");

    await service.tickScheduledDeployments();

    expect(beginScheduledSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        run: expect.objectContaining({
          triggerContext: {
            kind: "schedule",
            scheduledAt: "2026-01-01T00:00:00.000Z",
          },
        }),
      }),
    );
  });
});
