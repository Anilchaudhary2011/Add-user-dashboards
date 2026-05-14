import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable, map } from 'rxjs';

import { User, UserRole, USER_ROLES } from '../models/user.model';

@Injectable({ providedIn: 'root' })
export class UserService {
  private readonly seedUsers: User[] = [
    { id: 1, name: 'Aarav Sharma', email: 'aarav.sharma@example.com', role: 'Admin' },
    { id: 2, name: 'Priya Patel', email: 'priya.patel@example.com', role: 'Editor' },
    { id: 3, name: 'Rohan Mehta', email: 'rohan.mehta@example.com', role: 'Viewer' },
    { id: 4, name: 'Sneha Verma', email: 'sneha.verma@example.com', role: 'Editor' },
  ];

  private readonly usersSubject = new BehaviorSubject<User[]>(this.seedUsers);

  readonly users$: Observable<User[]> = this.usersSubject.asObservable();

  /**
   * Adds a new user to the store and emits the updated list to all subscribers.
   */
  addUser(user: Omit<User, 'id'>): void {
    const current = this.usersSubject.getValue();
    const nextId = current.length ? Math.max(...current.map((u) => u.id)) + 1 : 1;
    const newUser: User = { id: nextId, ...user };
    this.usersSubject.next([...current, newUser]);
  }

  /**
   * Returns an observable that emits a role-distribution map whenever users change.
   */
  getRoleDistribution$(): Observable<Record<UserRole, number>> {
    return this.users$.pipe(
      map((users) => {
        const initial = USER_ROLES.reduce(
          (acc, role) => ({ ...acc, [role]: 0 }),
          {} as Record<UserRole, number>
        );
        return users.reduce((acc, user) => {
          acc[user.role] += 1;
          return acc;
        }, initial);
      })
    );
  }
}
