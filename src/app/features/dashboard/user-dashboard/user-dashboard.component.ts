import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ComponentRef,
  ElementRef,
  OnDestroy,
  OnInit,
  ViewChild,
  ViewContainerRef,
} from '@angular/core';
import { combineLatest, Subject, takeUntil } from 'rxjs';

import { User, UserRole, USER_ROLES } from '../../../models/user.model';
import { UserService } from '../../../services/user.service';

// Type-only import; the actual library is loaded dynamically (lazy).
import type { Chart as ChartType, ChartConfiguration } from 'chart.js';

@Component({
  selector: 'app-user-dashboard',
  templateUrl: './user-dashboard.component.html',
  styleUrls: ['./user-dashboard.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UserDashboardComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('chartCanvas') chartCanvas?: ElementRef<HTMLCanvasElement>;
  @ViewChild('modalHost', { read: ViewContainerRef })
  modalHost?: ViewContainerRef;

  users: User[] = [];
  filteredUsers: User[] = [];
  pagedUsers: User[] = [];
  roleDistribution: Record<UserRole, number> = {
    Admin: 0,
    Editor: 0,
    Viewer: 0,
  };

  searchTerm = '';
  roleFilter: '' | UserRole = '';
  readonly roles = USER_ROLES;

  pageSize = 5;
  currentPage = 1;
  totalPages = 1;

  isChartLoading = true;
  isFormLoading = false;
  isModalOpen = false;

  private chart?: ChartType;
  private chartViewReady = false;
  private chartReady = false;
  private modalRef?: ComponentRef<unknown>;
  private readonly destroy$ = new Subject<void>();

  constructor(
    private readonly userService: UserService,
    private readonly cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    combineLatest([
      this.userService.users$,
      this.userService.getRoleDistribution$(),
    ])
      .pipe(takeUntil(this.destroy$))
      .subscribe(([users, distribution]) => {
        this.users = users;
        this.roleDistribution = distribution;
        this.applyFilters();
        this.updateChart();
        this.cdr.markForCheck();
      });
  }

  ngAfterViewInit(): void {
    this.chartViewReady = true;
    void this.initChart();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
    this.chart?.destroy();
    this.modalRef?.destroy();
  }

  /* ===================== Chart.js (lazy-loaded) ===================== */

  private async initChart(): Promise<void> {
    if (!this.chartViewReady || !this.chartCanvas) {
      return;
    }
    try {
      // Dynamic import => Chart.js is split into a separate chunk and loaded on demand.
      const chartModule = await import('chart.js/auto');
      const Chart = chartModule.default;

      const config: ChartConfiguration<'pie'> = {
        type: 'pie',
        data: {
          labels: [...USER_ROLES],
          datasets: [
            {
              data: USER_ROLES.map((r) => this.roleDistribution[r]),
              backgroundColor: ['#1c4980', '#383838', '#7a98c2'],
              borderColor: '#ffffff',
              borderWidth: 2,
              hoverOffset: 8,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: {
              position: 'bottom',
              labels: {
                color: '#383838',
                font: { size: 13, weight: 600 },
                padding: 16,
                usePointStyle: true,
              },
            },
            tooltip: {
              backgroundColor: '#383838',
              titleColor: '#fff',
              bodyColor: '#fff',
              padding: 12,
              cornerRadius: 6,
            },
          },
        },
      };

      this.chart = new Chart(this.chartCanvas.nativeElement, config);
      this.chartReady = true;
      this.isChartLoading = false;
      this.cdr.markForCheck();
    } catch (err) {
      console.error('Failed to load Chart.js', err);
      this.isChartLoading = false;
      this.cdr.markForCheck();
    }
  }

  private updateChart(): void {
    if (!this.chartReady || !this.chart) {
      return;
    }
    this.chart.data.datasets[0].data = USER_ROLES.map(
      (r) => this.roleDistribution[r]
    );
    this.chart.update('none');
  }

  /* ===================== Lazy-loaded modal ===================== */

  async openAddUserModal(): Promise<void> {
    if (this.isModalOpen || this.isFormLoading) {
      return;
    }
    this.isFormLoading = true;
    this.cdr.markForCheck();

    try {
      const { UserFormComponent } = await import(
        '../user-form/user-form.component'
      );

      if (!this.modalHost) {
        throw new Error('Modal host not available');
      }
      this.modalHost.clear();
      const ref = this.modalHost.createComponent(UserFormComponent);

      ref.instance.userSubmit.subscribe((value) => {
        this.userService.addUser(value);
        this.closeModal();
      });
      ref.instance.cancel.subscribe(() => this.closeModal());

      this.modalRef = ref;
      this.isModalOpen = true;
    } catch (err) {
      console.error('Failed to lazy-load UserFormComponent', err);
    } finally {
      this.isFormLoading = false;
      this.cdr.markForCheck();
    }
  }

  closeModal(): void {
    this.modalRef?.destroy();
    this.modalRef = undefined;
    this.modalHost?.clear();
    this.isModalOpen = false;
    this.cdr.markForCheck();
  }

  /* ===================== Filtering & pagination ===================== */

  onSearchChange(value: string): void {
    this.searchTerm = value;
    this.currentPage = 1;
    this.applyFilters();
  }

  onRoleFilterChange(value: string): void {
    this.roleFilter = value as '' | UserRole;
    this.currentPage = 1;
    this.applyFilters();
  }

  goToPage(page: number): void {
    if (page < 1 || page > this.totalPages) {
      return;
    }
    this.currentPage = page;
    this.updatePagedUsers();
  }

  private applyFilters(): void {
    const term = this.searchTerm.trim().toLowerCase();
    this.filteredUsers = this.users.filter((u) => {
      const matchesTerm =
        !term ||
        u.name.toLowerCase().includes(term) ||
        u.email.toLowerCase().includes(term);
      const matchesRole = !this.roleFilter || u.role === this.roleFilter;
      return matchesTerm && matchesRole;
    });

    this.totalPages = Math.max(
      1,
      Math.ceil(this.filteredUsers.length / this.pageSize)
    );
    if (this.currentPage > this.totalPages) {
      this.currentPage = this.totalPages;
    }
    this.updatePagedUsers();
  }

  private updatePagedUsers(): void {
    const start = (this.currentPage - 1) * this.pageSize;
    this.pagedUsers = this.filteredUsers.slice(start, start + this.pageSize);
  }

  /* ===================== Helpers for the template ===================== */

  trackById(_: number, user: User): number {
    return user.id;
  }

  getRoleBadgeClass(role: UserRole): string {
    return `badge badge-${role.toLowerCase()}`;
  }

  get pageNumbers(): number[] {
    return Array.from({ length: this.totalPages }, (_, i) => i + 1);
  }

  get totalUsers(): number {
    return this.users.length;
  }
}
