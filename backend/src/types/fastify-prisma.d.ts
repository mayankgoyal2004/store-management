import "fastify";
import { PrismaClient } from "../../generated/prisma/client.js";
import { Logger } from "winston";

declare module "fastify" {
    interface FastifyInstance {
        prisma: PrismaClient;
        adminLogger: Logger;
        userLogger: Logger;
        commonLogger: Logger;
    }
}
