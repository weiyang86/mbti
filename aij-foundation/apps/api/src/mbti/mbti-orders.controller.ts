import { Body, Controller, Get, Header, Headers, HttpCode, Param, Post, Query, Req, SetMetadata, UseFilters, UseGuards } from "@nestjs/common";
import { GuestRequest, MBTI_RAW, MbtiErrorFilter, MbtiGuestGuard } from "./mbti.http";
import { MbtiOrdersService } from "./mbti-orders.service";
import { MbtiWechatPayService } from "./mbti-wechat-pay.service";
import { Permissions } from "../common/decorators/permissions.decorator";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { PermissionsGuard } from "../common/guards/permissions.guard";
import { MbtiOpsOrdersService } from "./mbti-ops-orders.service";
import { MbtiOpsRefundService } from "./mbti-ops-refund.service";
import { PAYMENT_REFUND_REQUEST } from "../../../../scripts/payment-admin-policy.cjs";
import type { AdminRequest } from "../auth/auth.types";

@Controller("v1")
@SetMetadata(MBTI_RAW, true)
@UseFilters(MbtiErrorFilter)
@UseGuards(MbtiGuestGuard)
export class MbtiOrdersController {
  constructor(private readonly orders: MbtiOrdersService, private readonly wechatPay: MbtiWechatPayService) {}
  @Get("products") @Header("Cache-Control", "no-store") products() { return this.orders.products(); }
  @Post("orders") @Header("Cache-Control", "no-store") create(@Req() req: GuestRequest, @Body() body: unknown, @Headers("idempotency-key") key: unknown) { return this.orders.create(req.mbtiOwnerId, body, key); }
  @Post("orders/:id/pay") @HttpCode(200) @Header("Cache-Control", "no-store")
  pay(@Req() req: GuestRequest, @Param("id") id: string, @Headers("x-mbti-pay-channel") channel: unknown) {
    return this.wechatPay.pay(req.mbtiOwnerId, id, channel);
  }
  @Post("orders/:id/native-pay") @HttpCode(200) @Header("Cache-Control", "no-store")
  nativePay(@Req() req: GuestRequest, @Param("id") id: string) {
    return this.wechatPay.nativePay(req.mbtiOwnerId, id);
  }
  @Get("orders") @Header("Cache-Control", "no-store") list(@Req() req: GuestRequest, @Query("limit") limit: unknown, @Query("cursor") cursor: unknown) { return this.orders.list(req.mbtiOwnerId, limit, cursor); }
  @Get("orders/:id") @Header("Cache-Control", "no-store") status(@Req() req: GuestRequest, @Param("id") id: string) { return this.orders.status(req.mbtiOwnerId, id); }
  @Get("entitlements/me") @Header("Cache-Control", "no-store") entitlements(@Req() req: GuestRequest) { return this.orders.entitlements(req.mbtiOwnerId); }
}

// Existing Foundation Auth/RBAC owners remain authoritative; no ops token or guest bypass.
@Controller("admin/mbti/orders")
@SetMetadata(MBTI_RAW, true)
@UseFilters(MbtiErrorFilter)
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class MbtiOrdersAdminController {
  constructor(
    private readonly orders: MbtiOrdersService,
    private readonly collection: MbtiOpsOrdersService,
    private readonly refunds: MbtiOpsRefundService,
  ) {}
  @Get() @Permissions("mbti:orders:read") @Header("Cache-Control", "no-store")
  list(@Query() query: unknown) { return this.collection.list(query); }
  @Get(":id/user") @Permissions("mbti:orders:read") @Header("Cache-Control", "no-store")
  user(@Param("id") id: string) { return this.orders.adminUser(id); }
  @Get("export.csv") @Permissions("mbti:ops:access", "mbti:ops:export") @Header("Cache-Control", "no-store")
  @Header("Content-Type", "text/csv; charset=utf-8") @Header("Content-Disposition", 'attachment; filename="mbti-orders.csv"') @Header("X-Content-Type-Options", "nosniff")
  exportCsv(@Req() req: AdminRequest, @Query() query: unknown) { return this.collection.exportCsv(req.user!.id, query); }
  @Get("summary") @Permissions("mbti:orders:read") @Header("Cache-Control", "no-store")
  summary(@Query() query: unknown) { return this.collection.summary(query); }
  @Post(":id/refund-requests") @Permissions("mbti:orders:read", PAYMENT_REFUND_REQUEST) @Header("Cache-Control", "no-store")
  createRefund(@Req() req: AdminRequest, @Param("id") id: string, @Body() body: unknown) {
    return this.refunds.create(id, body, req.user!.id, req.correlationId);
  }
  @Get(":id") @Permissions("mbti:orders:read") @Header("Cache-Control", "no-store")
  get(@Param("id") id: string) { return this.orders.operations(id); }
}
