import { Prisma } from "../../generated/prisma/client";
import type { EntityType } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { buildPagination, toSkipTake } from "../../utils/pagination";
import type { IActivityLogQuery } from "./activityLog.interface";

type Db = Pick<Prisma.TransactionClient, "activityLog">;

export interface IRecordActivity {
  organizationId: string;
  actorId: string | null;
  entityType: EntityType;
  entityId: string;
  action: string;
  // projectId in metadata lets project timelines include task events.
  metadata?: Record<string, unknown> & { projectId?: string };
}

// Call with the transaction client so the log commits with the change it describes.
export const recordActivity = (db: Db, entry: IRecordActivity) =>
  db.activityLog.create({
    data: {
      organizationId: entry.organizationId,
      actorId: entry.actorId,
      entityType: entry.entityType,
      entityId: entry.entityId,
      action: entry.action,
      metadata: (entry.metadata ?? undefined) as Prisma.InputJsonValue,
    },
  });

export const activitySelect = {
  id: true,
  organizationId: true,
  entityType: true,
  entityId: true,
  action: true,
  metadata: true,
  createdAt: true,
  actor: { select: { id: true, name: true, email: true, avatarUrl: true } },
} satisfies Prisma.ActivityLogSelect;

export const listActivity = async (
  where: Prisma.ActivityLogWhereInput,
  query: { page: number; limit: number },
) => {
  const [data, total] = await prisma.$transaction([
    prisma.activityLog.findMany({
      where,
      select: activitySelect,
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      ...toSkipTake(query),
    }),
    prisma.activityLog.count({ where }),
  ]);
  return { data, pagination: buildPagination(query, total) };
};

const listOrganizationActivity = (
  organizationId: string,
  query: IActivityLogQuery,
) => {
  const where: Prisma.ActivityLogWhereInput = {
    organizationId,
    entityType: query.entityType,
    entityId: query.entityId,
    actorId: query.actorId,
    action: query.action,
    ...(query.projectId && {
      OR: [
        { entityType: "PROJECT", entityId: query.projectId },
        { metadata: { path: ["projectId"], equals: query.projectId } },
      ],
    }),
    ...((query.from || query.to) && {
      createdAt: { gte: query.from, lte: query.to },
    }),
  };
  return listActivity(where, query);
};

export const activityLogService = { listOrganizationActivity };
