import { Customer, CustomerSession, User } from "../generated/prisma/client.js";

declare global {
  namespace Express {
    interface Request {
      customer?: Customer;
      customerSession?: CustomerSession;
      user?: User;
    }
  }
}
