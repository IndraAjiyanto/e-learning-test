import { Injectable } from '@nestjs/common';
import { Course } from 'src/entities/course.entity';
import { InstallmentPayment } from 'src/entities/installment-payment.entity';
import { Payment } from 'src/entities/payment.entity';
import { UserCourse } from 'src/entities/user_course.entity';
import { CreatePaymentDto } from './dto/create-payment.dto';
import { UpdatePaymentDto } from './dto/update-payment.dto';
import {
  AdminPaymentsOverviewData,
  ApiCreatePaymentInput,
  ApiGatewayRedirectResult,
  ApiInstallmentMonthInput,
  DirectXenditPaymentResult,
  EffectivePaymentSettings,
  ManualInstallmentMonthSubmissionResult,
  ManualPaymentSubmissionResult,
  ManualReuploadSubmissionResult,
  MonthlyInstallmentResult,
  PaymentFailedViewData,
  PaymentFormData,
  PaymentSettingsPatchInput,
  PaymentSuccessPageResult,
  RegistrationPageResult,
  ReviewMainPaymentResult,
  ReviewManualInstallmentResult,
  UpdatePaymentSettingsResult,
  XenditOrderResult,
} from './payments.types';
import { PaymentCheckoutService } from './services/payment-checkout.service';
import { PaymentEnrollmentService } from './services/payment-enrollment.service';
import { PaymentInstallmentQueryService } from './services/payment-installment-query.service';
import { PaymentWorkflowService } from './services/payment-workflow.service';

export type { PaymentFormData, XenditOrderResult, MonthlyInstallmentResult };

/**
 * Facade service untuk modul Payments.
 *
 * Tanggung jawab domain dipecah ke empat sub-service bebas circular dependency:
 * - `PaymentEnrollmentService`: Validasi kuota, enrolment/unenrolment peserta, & pembersihan file bukti.
 * - `PaymentCheckoutService`: Pembuatan order manual/Xendit (full & DP cicilan), kalkulasi voucher/snapshot, & re-upload bukti.
 * - `PaymentInstallmentQueryService`: Rekonsiliasi status Xendit, cicilan bulanan, riwayat transaksi student, & rekap admin.
 * - `PaymentWorkflowService`: Orkestrasi workflow halaman pendaftaran/sukses/gagal, upload & cleanup file bukti, verifikasi super admin, serta API pembayaran.
 */
@Injectable()
export class PaymentsService {
  constructor(
    private readonly enrollmentService: PaymentEnrollmentService,
    private readonly checkoutService: PaymentCheckoutService,
    private readonly installmentQueryService: PaymentInstallmentQueryService,
    private readonly workflowService: PaymentWorkflowService,
  ) {}

  // ======================== QUOTA, ENROLLMENT & FILES ========================

  checkQuota(courseId: string, existingCourse?: Course): Promise<void> {
    return this.enrollmentService.checkQuota(courseId, existingCourse);
  }

  countEnrolledStudents(courseId: string): Promise<number> {
    return this.enrollmentService.countEnrolledStudents(courseId);
  }

  isCourseFull(courseId: string): Promise<boolean> {
    return this.enrollmentService.isCourseFull(courseId);
  }

  addUserToCourse(userId: string, courseId: string) {
    return this.enrollmentService.addUserToCourse(userId, courseId);
  }

  removeCourseUser(userId: string, courseId: string): Promise<UserCourse> {
    return this.enrollmentService.removeCourseUser(userId, courseId);
  }

  findCourse(courseId: string) {
    return this.enrollmentService.findCourse(courseId);
  }

  findCourseById(courseId: string) {
    return this.enrollmentService.findCourseById(courseId);
  }

  deleteFile(url: string) {
    return this.enrollmentService.deleteFile(url);
  }

  // ======================== CHECKOUT & PAYMENT MUTATIONS ========================

  checkPayment(userId: string, courseId: string) {
    return this.checkoutService.checkPayment(userId, courseId);
  }

  findUserActivePayment(
    userId: string,
    courseId: string,
  ): Promise<Payment | null> {
    return this.checkoutService.findUserActivePayment(userId, courseId);
  }

  create(createPaymentDto: CreatePaymentDto) {
    return this.checkoutService.create(createPaymentDto);
  }

  createXenditInvoice(
    userId: string,
    courseId: string,
    paymentMethod: string,
    promoCode?: string,
    formData?: PaymentFormData,
  ): Promise<XenditOrderResult> {
    return this.checkoutService.createXenditInvoice(
      userId,
      courseId,
      paymentMethod,
      promoCode,
      formData,
    );
  }

  reuploadManualProof(userId: string, paymentId: string, file: string) {
    return this.checkoutService.reuploadManualProof(userId, paymentId, file);
  }

  findOne(paymentId: string) {
    return this.checkoutService.findOne(paymentId);
  }

  update(paymentId: string, updatePaymentDto: UpdatePaymentDto) {
    return this.checkoutService.update(paymentId, updatePaymentDto);
  }

  getPaymentByNo(no: string) {
    return this.checkoutService.getPaymentByNo(no);
  }

  getPaymentById(id: string): Promise<Payment | null> {
    return this.checkoutService.getPaymentById(id);
  }

  // ======================== INSTALLMENTS, RECONCILIATION & HISTORY ========================

  reconcileUserPayments(userId: string) {
    return this.installmentQueryService.reconcileUserPayments(userId);
  }

  async getUserInstallmentDetail(userId: string) {
    await this.reconcileUserPayments(userId).catch(() => undefined);
    return this.installmentQueryService.buildUserInstallmentDetail(userId);
  }

  async findPaymentHistory(userId: string) {
    await this.reconcileUserPayments(userId).catch(() => undefined);
    return this.installmentQueryService.buildPaymentHistory(userId, (uid) =>
      this.installmentQueryService.buildUserInstallmentDetail(uid),
    );
  }

  getReconciledUserPayments(userId: string): Promise<Payment[]> {
    return this.workflowService.getReconciledUserPayments(userId);
  }

  findPayment(userId: string) {
    return this.installmentQueryService.findPayment(userId);
  }

  findInstallments(userId: string) {
    return this.installmentQueryService.findInstallments(userId);
  }

  findRegistration(userId: string) {
    return this.installmentQueryService.findRegistration(userId);
  }

  findAll() {
    return this.installmentQueryService.findAll();
  }

  findAllInstallments() {
    return this.installmentQueryService.findAllInstallments();
  }

  findAllRegistrations() {
    return this.installmentQueryService.findAllRegistrations();
  }

  getInstallmentPaymentByNo(no: string) {
    return this.installmentQueryService.getInstallmentPaymentByNo(no);
  }

  updateInstallmentPayment(row: InstallmentPayment) {
    return this.installmentQueryService.updateInstallmentPayment(row);
  }

  createMonthlyInstallmentInvoice(
    userId: string,
    parentPaymentId: string,
    month: number,
  ): Promise<MonthlyInstallmentResult> {
    return this.installmentQueryService.createMonthlyInstallmentInvoice(
      userId,
      parentPaymentId,
      month,
    );
  }

  createManualInstallmentPayment(
    userId: string,
    parentPaymentId: string,
    month: number,
    file: string,
    applicant?: Partial<
      Pick<
        Payment,
        | 'referalSource'
        | 'current_status'
        | 'user_fullname'
        | 'user_email'
        | 'user_no'
      >
    >,
  ) {
    return this.installmentQueryService.createManualInstallmentPayment(
      userId,
      parentPaymentId,
      month,
      file,
      applicant,
    );
  }

  // ======================== CONTROLLER WORKFLOW ORCHESTRATION ========================

  resolvePaymentSuccessPage(
    orderId: string,
  ): Promise<PaymentSuccessPageResult> {
    return this.workflowService.resolvePaymentSuccessPage(orderId);
  }

  getPaymentFailedViewData(orderId: string): Promise<PaymentFailedViewData> {
    return this.workflowService.getPaymentFailedViewData(orderId);
  }

  initiateDirectXenditPayment(
    userId: string,
    courseId: string,
    body: Record<string, unknown>,
  ): Promise<DirectXenditPaymentResult> {
    return this.workflowService.initiateDirectXenditPayment(
      userId,
      courseId,
      body,
    );
  }

  submitManualFullPayment(params: {
    userId: string;
    courseId: string;
    body: Record<string, unknown>;
    uploadedFile: string;
  }): Promise<ManualPaymentSubmissionResult> {
    return this.workflowService.submitManualFullPayment(params);
  }

  submitManualProofReupload(params: {
    userId: string;
    paymentId: string;
    uploadedFile: string;
  }): Promise<ManualReuploadSubmissionResult> {
    return this.workflowService.submitManualProofReupload(params);
  }

  submitManualDownPayment(params: {
    userId: string;
    courseId: string;
    installmentsId: string;
    body: Record<string, unknown>;
    createPaymentDto?: CreatePaymentDto;
    uploadedFile: string;
  }): Promise<ManualPaymentSubmissionResult> {
    return this.workflowService.submitManualDownPayment(params);
  }

  submitManualInstallmentMonthProof(params: {
    userId: string;
    paymentId: string;
    month: string | number;
    body: Record<string, unknown>;
    uploadedFile: string;
  }): Promise<ManualInstallmentMonthSubmissionResult> {
    return this.workflowService.submitManualInstallmentMonthProof(params);
  }

  reviewManualInstallmentPayment(
    id: string,
    proses: string,
  ): Promise<ReviewManualInstallmentResult> {
    return this.workflowService.reviewManualInstallmentPayment(id, proses);
  }

  resolveRegistrationPage(params: {
    courseId: string;
    userId?: string;
    method?: string;
  }): Promise<RegistrationPageResult> {
    return this.workflowService.resolveRegistrationPage(params);
  }

  getAdminPaymentsOverview(): Promise<AdminPaymentsOverviewData> {
    return this.workflowService.getAdminPaymentsOverview();
  }

  reviewMainPayment(params: {
    paymentId: string;
    proses: string;
    updatePaymentDto?: UpdatePaymentDto;
  }): Promise<ReviewMainPaymentResult> {
    return this.workflowService.reviewMainPayment(params);
  }

  getEffectivePaymentSettings(): Promise<EffectivePaymentSettings> {
    return this.workflowService.getEffectivePaymentSettings();
  }

  updatePaymentChannelSettings(
    body?: PaymentSettingsPatchInput,
  ): Promise<UpdatePaymentSettingsResult> {
    return this.workflowService.updatePaymentChannelSettings(body);
  }

  createApiGatewayPayment(params: {
    userId?: string;
    body?: ApiCreatePaymentInput;
  }): Promise<ApiGatewayRedirectResult> {
    return this.workflowService.createApiGatewayPayment(params);
  }

  createApiMonthlyInstallmentPayment(params: {
    userId?: string;
    body?: ApiInstallmentMonthInput;
  }): Promise<ApiGatewayRedirectResult> {
    return this.workflowService.createApiMonthlyInstallmentPayment(params);
  }
}
